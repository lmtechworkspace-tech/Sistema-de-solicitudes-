'use strict';

/**
 * cumplimientoJefaturasMotor.js — motor de cálculo PURO (sin base de datos)
 * del módulo «% de cumplimiento de jefaturas» (pedido del Director, 14-12-2026).
 * Especificación: documentacion/modulo-cumplimiento-jefaturas/paquete/SPEC.md
 * y el análisis de brechas en documentacion/modulo-cumplimiento-jefaturas/
 * ANALISIS-construccion.md.
 *
 * Principio rector: «los números siempre cuadran». Cada vista devuelve su
 * cuadratura (total = suma por estado) y, por persona, además
 * total = en el cálculo + fuera del cálculo (con el motivo de cada uno).
 *
 * Política de configuración: los valores POR DEFECTO son los del SPEC 1.0 tal
 * como está escrito (así pasan T01–T16 del paquete). Las propuestas del
 * análisis que todavía decide el Director quedan como OPCIONES (ver
 * CONFIG_DEFECTO): cambiar una opción no cambia el código.
 *
 * Fechas: toda «fecha» es una etiqueta de día 'AAAA-MM-DD' en hora de Chile.
 * Un instante con zona (Z / ±hh:mm) se lleva al día de America/Santiago; un
 * texto con hora pero SIN zona ('2026-12-18T23:59') se lee como hora de pared
 * de Chile (se toma su día tal cual). Se compara por día (T12).
 *
 * Entradas (objetos planos, el llamador los arma desde las tablas):
 *  persona     { id, nombre, jefatura_id, es_jefatura, tiene_cuenta, activo }
 *  compromiso  { id|codigo, responsables_principales: [persona_id],
 *                fecha_limite (vigente), fecha_limite_original?,
 *                reprogramaciones: [{ fecha_anterior, fecha_nueva, solicitado_en?, aprobado_en }],
 *                avance_en?, fecha_cierre_real?, anulado_en?,
 *                bloqueos: [{ responsable_id, bloqueado_por_id, validado_en }] }
 *  funcion     { id, persona_id, nombre, frecuencia (semanal|quincenal|mensual),
 *                meta (null = por definir), dia_semana? (1=lun … 5=vie),
 *                aprobada_por_director, vigente_desde? }
 *  registro    { funcion_id, persona_id, periodo_id, cantidad }
 *  asistencia  { [persona_id]: { [periodo_id]: { dias_trabajados, dias_a_tiempo } } }
 */

const Utils = require('./utils');

const TZ = 'America/Santiago';

const ESTADOS = ['borrador', 'pendiente', 'en_curso', 'cumplido_a_tiempo', 'cumplido_con_atraso', 'vencido', 'anulado'];
// Los que entran a la cuadratura (borrador queda fuera del total: regla 10).
const ESTADOS_PUBLICADOS = ESTADOS.filter((e) => e !== 'borrador');
const ESTADOS_EN_CALCULO = ['cumplido_a_tiempo', 'cumplido_con_atraso', 'vencido'];

const CONFIG_DEFECTO = Object.freeze({
  pesos: { compromisos: 0.5, funciones: 0.3, equipo: 0.2 },
  puntajes: { cumplido_a_tiempo: 100, cumplido_con_atraso: 50, vencido: 0 },
  semaforo: {
    verde_desde: 90,
    amarillo_desde: 70,
    // 'decimal' (SPEC/T13: 89,99 es amarillo) | 'mostrado' (propuesta A4:
    // el color sale del entero que se ve, así «90» nunca es amarillo).
    base: 'decimal'
  },
  max_reprogramaciones_sin_castigo: 1,
  max_responsables_principales: 2,
  // Propuesta B2. 'sin_efecto' (SPEC) | 'con_atraso': una reprogramación
  // pedida después de `fecha_anterior − anticipación` castiga el cierre.
  reprogramacion_tardia: 'sin_efecto',
  reprogramacion_anticipacion_dias_habiles: 0,
  // Propuesta B3. 'permitir' (SPEC/T09) | 'no_validar': si quien bloquea es
  // del propio equipo del responsable, el compromiso sigue contando.
  bloqueo_propio_equipo: 'permitir',
  // 2026-12-15 (decisión de Luis): el % es POR MES, como el reporte de
  // cumplimiento de RLD y como el avance de las minutas. 'cuentan': lo que
  // vence en el mes y sigue abierto entra al cálculo con 0 hasta que se
  // cumpla (lo cumplido sobre todo lo del mes). 'fuera': solo cuenta lo que
  // ya se cumplió o venció (regla del SPEC 1.0, por quincena).
  pendientes_del_periodo: 'cuentan',
  // Propuesta B10. false (SPEC) | true: la puntualidad propia entra como una
  // función más de la jefatura.
  puntualidad_propia: false,
  // Propuesta B14. Mínimo de ítems para que un componente cuente (1 = SPEC).
  minimo_items_componente: 1,
  // Propuesta B15. 'simple' (SPEC) | 'ponderado' (por ítems medidos).
  promedio_trimestral: 'simple',
  // 2026-12-17 (reunión de jefaturas 15-12, decisión D2 A): 'pesos' (SPEC:
  // compromisos/funciones/equipo con pesos) | 'fijas_variables' (% de las
  // tareas fijas y % de las variables; el final es el promedio simple de los
  // dos; sin fijas, el final es el de variables; el equipo se ve pero no
  // suma). El módulo usa 'fijas_variables'; el motor conserva el SPEC.
  formula: 'pesos'
});

// --------------------------------------------------------------------------
// Configuración
// --------------------------------------------------------------------------
function esObjeto_(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function mezclar_(base, extra) {
  const out = Object.assign({}, base);
  Object.keys(extra || {}).forEach((k) => {
    out[k] = esObjeto_(base[k]) && esObjeto_(extra[k]) ? mezclar_(base[k], extra[k]) : extra[k];
  });
  return out;
}
function configurar(parcial) {
  const cfg = mezclar_(CONFIG_DEFECTO, parcial || {});
  const errores = [];
  const p = cfg.pesos;
  const suma = Number(p.compromisos) + Number(p.funciones) + Number(p.equipo);
  if (Math.abs(suma - 1) > 1e-9) errores.push('Los pesos deben sumar 1 (suman ' + suma + ').');
  if (!(cfg.semaforo.verde_desde > cfg.semaforo.amarillo_desde)) errores.push('El umbral verde debe ser mayor que el amarillo.');
  if (errores.length) {
    const e = new Error(errores.join(' '));
    e.codigo = 'CONFIG_INVALIDA';
    throw e;
  }
  return cfg;
}

// --------------------------------------------------------------------------
// Días y quincenas (aritmética de etiquetas en UTC: nunca reinterpreta zona)
// --------------------------------------------------------------------------
const RE_DIA = /^(\d{4}-\d{2}-\d{2})/;
const RE_ZONA = /(Z|[+-]\d{2}:?\d{2})$/;

function dia(valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (valor instanceof Date) return isNaN(valor.getTime()) ? '' : Utils.claveDia_(valor, TZ);
  const s = String(valor).trim();
  const m = RE_DIA.exec(s);
  if (m && !RE_ZONA.test(s)) return m[1];
  // 'AAAA-MM-DDT00:00:00.000Z' (cargas viejas) es etiqueta de día, no instante.
  const d = Utils.claveDiaCampo_(s, TZ);
  return d || '';
}
function partes_(d) { return d.split('-').map(Number); }
function desdeUtc_(t) { return new Date(t).toISOString().slice(0, 10); }
function sumarDias(d, n) {
  const [y, m, dd] = partes_(d);
  return desdeUtc_(Date.UTC(y, m - 1, dd + n));
}
function diaSemana(d) { const [y, m, dd] = partes_(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); }
function ultimoDiaMes_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function dos_(n) { return String(n).padStart(2, '0'); }
function feriadosSet_(feriados) {
  if (feriados instanceof Set) return feriados;
  return new Set((feriados || []).map((f) => dia(f)).filter(Boolean));
}
function esHabil(d, feriados) {
  const w = diaSemana(d);
  return w >= 1 && w <= 5 && !feriadosSet_(feriados).has(d);
}
function ultimoHabilHasta_(d, feriados) {
  const fs = feriadosSet_(feriados);
  let x = d;
  for (let i = 0; i < 15 && !esHabil(x, fs); i++) x = sumarDias(x, -1);
  return x;
}
function restarHabiles_(d, n, feriados) {
  const fs = feriadosSet_(feriados);
  let x = d;
  let quedan = n;
  while (quedan > 0) { x = sumarDias(x, -1); if (esHabil(x, fs)) quedan--; }
  return x;
}

// El período de medición es el MES (2026-12-15; antes, la quincena).
// id 'AAAA-MM'. Un id viejo de quincena ('AAAA-MM-Q1'/'-Q2') se lee como su mes.
function periodoDe(d) {
  const k = dia(d);
  if (!k) return null;
  const [y, m] = partes_(k);
  const mm = dos_(m);
  return { id: y + '-' + mm, inicio: y + '-' + mm + '-01', fin: y + '-' + mm + '-' + dos_(ultimoDiaMes_(y, m)) };
}
function periodoPorId(id) {
  const m = /^(\d{4})-(\d{2})(?:-Q[12])?$/.exec(String(id || ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return periodoDe(m[1] + '-' + m[2] + '-01');
}
/** Normaliza un id de período (también los viejos de quincena) a 'AAAA-MM'; '' si no es válido. */
function idPeriodo(id) { const p = periodoPorId(id); return p ? p.id : ''; }
function periodoSiguiente(q) { return periodoDe(sumarDias(q.fin, 1)); }
function periodoAnterior(q) { return periodoDe(sumarDias(q.inicio, -1)); }
function trimestreDe(q) {
  const [y, m] = partes_(q.inicio);
  return y + '-T' + (Math.floor((m - 1) / 3) + 1);
}
function periodosDelTrimestre(idTrimestre) {
  const m = /^(\d{4})-T([1-4])$/.exec(String(idTrimestre || ''));
  if (!m) return [];
  const y = Number(m[1]);
  const mesIni = (Number(m[2]) - 1) * 3 + 1;
  const out = [];
  for (let k = 0; k < 3; k++) out.push(periodoPorId(y + '-' + dos_(mesIni + k)));
  return out;
}
function diasDe_(q) {
  const out = [];
  for (let d = q.inicio; d <= q.fin; d = sumarDias(d, 1)) out.push(d);
  return out;
}

// --------------------------------------------------------------------------
// Tareas fijas (2026-12-17, decisión D1 A): una plantilla por tarea fija con
// una regla de fecha; cada mes se crea la tarea con su fecha.
//  regla 'dia_mes'      día N del mes (si el mes es más corto, el último día);
//  regla 'ultimo_habil' último día hábil del mes;
//  regla 'dia_habil'    N-ésimo día hábil del mes;
//  regla 'semanal'      cada semana el día N (1 = lunes … 5 = viernes).
// Si la fecha cae en un día no hábil se corre al hábil anterior ('antes') o
// al siguiente ('despues'), sin salir del mes; 'ninguno' la deja tal cual.
// --------------------------------------------------------------------------
// 2026-12-20 (reunión 18-12: «actividades diarias según el descriptor de cargo»): 'diaria' = cada día hábil.
const REGLAS_FIJAS = ['diaria', 'dia_mes', 'ultimo_habil', 'dia_habil', 'semanal'];
const DIAS_SEMANA = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes'];
function habilEnMes_(d, q, fs, paso) {
  const busca = (p) => {
    let x = d;
    for (let i = 0; i < 15 && !esHabil(x, fs); i++) x = sumarDias(x, p);
    return x >= q.inicio && x <= q.fin && esHabil(x, fs) ? x : null;
  };
  return busca(paso) || busca(-paso);
}
function ajustePlantilla_(p) {
  if (p.ajuste === 'antes' || p.ajuste === 'despues' || p.ajuste === 'ninguno') return p.ajuste;
  return p.regla === 'semanal' ? 'despues' : 'antes';
}
/** Fechas en que vence una tarea fija en el mes (lista ordenada, sin repetir). */
function fechasDePlantilla(p, periodo, feriados) {
  const q = typeof periodo === 'string' ? periodoPorId(periodo) : periodo;
  if (!q || !p) return [];
  const fs = feriadosSet_(feriados);
  const n = Number(p.dia) || 0;
  const [y, m] = partes_(q.inicio);
  const ajuste = ajustePlantilla_(p);
  const correr = (d) => (ajuste === 'ninguno' ? d : habilEnMes_(d, q, fs, ajuste === 'despues' ? 1 : -1));
  let out = [];
  if (p.regla === 'dia_mes' && n >= 1 && n <= 31) out = [correr(y + '-' + dos_(m) + '-' + dos_(Math.min(n, ultimoDiaMes_(y, m))))];
  else if (p.regla === 'ultimo_habil') out = [habilEnMes_(q.fin, q, fs, -1)];
  else if (p.regla === 'dia_habil' && n >= 1 && n <= 23) out = [diasDe_(q).filter((d) => esHabil(d, fs))[n - 1]];
  else if (p.regla === 'semanal' && n >= 1 && n <= 5) out = diasDe_(q).filter((d) => diaSemana(d) === n).map(correr);
  else if (p.regla === 'diaria') out = diasDe_(q).filter((d) => esHabil(d, fs));
  return out.filter(Boolean).filter((d, i, a) => a.indexOf(d) === i).sort();
}
/** La regla en palabras: «Día 30 de cada mes (si no es hábil, el hábil anterior)». */
function describirRegla(p) {
  const n = Number(p && p.dia) || 0;
  const aj = ajustePlantilla_(p || {});
  const corre = aj === 'ninguno' ? '' : ' (si no es hábil, el hábil ' + (aj === 'despues' ? 'siguiente' : 'anterior') + ')';
  switch (p && p.regla) {
    case 'diaria': return 'Cada día hábil';
    case 'dia_mes': return 'Día ' + n + ' de cada mes' + corre;
    case 'ultimo_habil': return 'Último día hábil de cada mes';
    case 'dia_habil': return 'Día hábil n.º ' + n + ' de cada mes';
    case 'semanal': return 'Cada ' + (DIAS_SEMANA[n] || '¿día?') + corre;
    default: return 'Regla no reconocida';
  }
}
/** '' si la regla sirve; si no, el motivo. */
function validarRegla(p) {
  const n = Number(p && p.dia);
  if (!p || REGLAS_FIJAS.indexOf(p.regla) === -1) return 'Elige la regla de la fecha.';
  if (p.regla === 'dia_mes' && !(n >= 1 && n <= 31)) return 'El día del mes va de 1 a 31.';
  if (p.regla === 'dia_habil' && !(n >= 1 && n <= 23)) return 'El día hábil va de 1 a 23.';
  if (p.regla === 'semanal' && !(n >= 1 && n <= 5)) return 'Elige el día de la semana (lunes a viernes).';
  return '';
}

// --------------------------------------------------------------------------
// Regla 1: plazo en texto → fecha concreta
// --------------------------------------------------------------------------
const MESES = { ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6,
  jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12 };
const PLAZOS_NO_ACEPTADOS = /(lo antes posible|desde ya|urgente|por definir|cuanto antes|asap|^ya$)/i;

function sinTildes_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }

/**
 * Convierte un plazo escrito en una fecha (regla 1). Devuelve
 * { fecha, regla } o { fecha: null, motivo } (queda en borrador).
 * «Esta semana» y «Semana del X» = último día HÁBIL de esa semana (propuesta
 * B11: si el viernes es feriado, el jueves). «Fin de mes» y «<mes> <año>» =
 * último día hábil del mes. «1er/2º semestre <año>» = último hábil del semestre.
 */
function fechaDesdePlazo(texto, hoy, feriados) {
  const t = sinTildes_(texto).toLowerCase().trim();
  const base = dia(hoy);
  if (!t) return { fecha: null, motivo: 'sin plazo' };
  if (PLAZOS_NO_ACEPTADOS.test(t)) return { fecha: null, motivo: 'plazo no aceptado (regla 1): «' + texto + '»' };
  const anioBase = Number(base.slice(0, 4));
  let m;
  // dd-mm(-aaaa) o dd/mm(/aaaa); si hay más de una fecha en el texto, es ambiguo.
  const fechas = t.match(/\b\d{1,2}[-/]\d{1,2}(?:[-/]\d{4})?\b/g) || [];
  if (fechas.length > 1) return { fecha: null, motivo: 'plazo ambiguo: «' + texto + '»' };
  if (/semana del/.test(t) && fechas.length === 1) {
    const [d1, m1, y1] = fechas[0].split(/[-/]/).map(Number);
    const ini = (y1 || anioBase) + '-' + dos_(m1) + '-' + dos_(d1);
    return { fecha: ultimoHabilHasta_(sumarDias(ini, 5 - diaSemana(ini)), feriados), regla: 'semana' };
  }
  if (fechas.length === 1) {
    const [d1, m1, y1] = fechas[0].split(/[-/]/).map(Number);
    let y = y1 || anioBase;
    let f = y + '-' + dos_(m1) + '-' + dos_(d1);
    if (!y1 && f < base) f = (y + 1) + '-' + dos_(m1) + '-' + dos_(d1); // «05-01» dicho en diciembre = enero siguiente
    return { fecha: f, regla: 'fecha' };
  }
  if (/esta semana/.test(t)) {
    const w = diaSemana(base);
    const viernes = sumarDias(base, w === 0 ? -2 : (5 - w));
    return { fecha: ultimoHabilHasta_(viernes, feriados), regla: 'esta_semana' };
  }
  if (/fin de mes/.test(t)) {
    const [y, mm] = partes_(base);
    return { fecha: ultimoHabilHasta_(y + '-' + dos_(mm) + '-' + dos_(ultimoDiaMes_(y, mm)), feriados), regla: 'fin_de_mes' };
  }
  if ((m = /(1(?:er|ro)?|primer|2(?:do|o)?|segundo)\s*semestre\s*(\d{4})?/.exec(t))) {
    const y = Number(m[2] || anioBase);
    const primero = /^(1|primer)/.test(m[1]);
    const f = primero ? y + '-06-30' : y + '-12-31';
    return { fecha: ultimoHabilHasta_(f, feriados), regla: 'semestre' };
  }
  if ((m = /\b([a-z]+)\.?\s+(\d{4})\b/.exec(t)) && MESES[m[1]]) {
    const y = Number(m[2]);
    const mm = MESES[m[1]];
    return { fecha: ultimoHabilHasta_(y + '-' + dos_(mm) + '-' + dos_(ultimoDiaMes_(y, mm)), feriados), regla: 'mes' };
  }
  return { fecha: null, motivo: 'plazo no reconocido: «' + texto + '»' };
}

// --------------------------------------------------------------------------
// Estado de un compromiso en un día
// --------------------------------------------------------------------------
function idDe_(c) { return c.codigo || c.id; }
function principales_(c) {
  return (c.responsables_principales || []).map((r) => (typeof r === 'object' ? r.id : r)).filter(Boolean);
}
function reprogAprobadas_(c, hasta) {
  return (c.reprogramaciones || [])
    .filter((r) => r && dia(r.aprobado_en) && (!hasta || dia(r.aprobado_en) <= hasta))
    .slice()
    .sort((a, b) => (dia(a.aprobado_en) < dia(b.aprobado_en) ? -1 : dia(a.aprobado_en) > dia(b.aprobado_en) ? 1 : (a.numero || 0) - (b.numero || 0)));
}
function fechaOriginal(c) {
  if (c.fecha_limite_original) return dia(c.fecha_limite_original);
  const aprob = reprogAprobadas_(c, null);
  if (aprob.length) return dia(aprob[0].fecha_anterior);
  return dia(c.fecha_limite);
}
/** Fecha límite vigente al terminar el día `hasta` (criterio 6: sin aprobación no cambia). */
function fechaVigenteEn(c, hasta) {
  let f = fechaOriginal(c);
  reprogAprobadas_(c, hasta).forEach((r) => { f = dia(r.fecha_nueva) || f; });
  return f;
}

/** Borrador = sin fecha o sin responsable principal con cuenta (sección 6). */
function motivoBorrador(c, personasPorId) {
  if (!fechaOriginal(c)) return 'sin fecha límite';
  const ps = principales_(c);
  if (!ps.length) return 'sin responsable principal';
  if (personasPorId) {
    const sinCuenta = ps.filter((id) => !personasPorId[id] || !personasPorId[id].tiene_cuenta);
    if (sinCuenta.length) return 'responsable sin cuenta: ' + sinCuenta.map((id) => (personasPorId[id] && personasPorId[id].nombre) || id).join(', ');
  }
  return '';
}

function reprogEsTardia_(r, cfg, feriados) {
  const anterior = dia(r.fecha_anterior);
  const pedida = dia(r.solicitado_en) || dia(r.aprobado_en);
  if (!anterior || !pedida) return false;
  const limite = restarHabiles_(anterior, Number(cfg.reprogramacion_anticipacion_dias_habiles) || 0, feriados);
  return pedida > limite;
}
/** ¿El cierre (en el día `cierre`) se castiga a «con atraso» por sus reprogramaciones? (regla 6) */
function cierreCastigado_(c, cierre, cfg, feriados) {
  const aprob = reprogAprobadas_(c, cierre);
  if (aprob.length > cfg.max_reprogramaciones_sin_castigo) return 'reprogramado ' + aprob.length + ' veces';
  if (cfg.reprogramacion_tardia === 'con_atraso' && aprob.some((r) => reprogEsTardia_(r, cfg, feriados))) return 'reprogramación tardía';
  return '';
}

/**
 * Estado del compromiso visto en el día `corte`.
 * `finDelDia` = true mira el cierre del día (lo que vencía ese día y sigue
 * abierto ya es `vencido`: así se congela una quincena, nota de 8.1).
 * false = mira el día en curso (lo que vence hoy sigue pendiente: así se ve
 * el tablero provisional y así corre el proceso de las 00:05).
 */
function estadoEn(c, corte, opciones) {
  const o = opciones || {};
  const cfg = o.config || CONFIG_DEFECTO;
  const d = dia(corte);
  if (motivoBorrador(c, o.personasPorId)) return { estado: 'borrador', motivo: motivoBorrador(c, o.personasPorId) };
  const anulado = dia(c.anulado_en);
  if (anulado && anulado <= d) return { estado: 'anulado' };
  const cierre = dia(c.fecha_cierre_real);
  if (cierre && cierre <= d) {
    const f = fechaVigenteEn(c, cierre);
    const castigo = cierreCastigado_(c, cierre, cfg, o.feriados);
    if (castigo) return { estado: 'cumplido_con_atraso', fecha_limite: f, motivo: castigo };
    return { estado: cierre <= f ? 'cumplido_a_tiempo' : 'cumplido_con_atraso', fecha_limite: f };
  }
  const f = fechaVigenteEn(c, d);
  if (o.finDelDia ? f <= d : f < d) return { estado: 'vencido', fecha_limite: f };
  const avance = dia(c.avance_en);
  return { estado: avance && avance <= d ? 'en_curso' : 'pendiente', fecha_limite: f };
}

/**
 * El ÚNICO período (mes) en que cuenta el compromiso (regla 9), mirando lo que se
 * sabía hasta el día `hasta`. Se recorre desde la quincena de la fecha
 * original: cuenta en la primera quincena Q cuya fecha vigente al cierre de
 * Q ya llegó (≤ Q.fin). Si se reprogramó antes de ese cierre a otra
 * quincena, salta allá; si se reprogramó DESPUÉS, ya contó (vencido) y no
 * vuelve a contar.
 */
function periodoQueCuenta(c, hasta) {
  const orig = fechaOriginal(c);
  if (!orig) return null;
  const tope = dia(hasta) || '9999-12-31';
  // Se parte de la fecha MÁS TEMPRANA conocida hasta `tope` (si se adelantó a
  // una quincena anterior a la original, cuenta allá).
  const inicio = reprogAprobadas_(c, tope).reduce((min, r) => {
    const f = dia(r.fecha_nueva);
    return f && f < min ? f : min;
  }, orig);
  let q = periodoDe(inicio);
  for (let i = 0; i < 200; i++) {
    const mirar = q.fin < tope ? q.fin : tope;
    const f = fechaVigenteEn(c, mirar);
    if (f <= q.fin) return q;
    q = periodoDe(f);
  }
  return null;
}

// --------------------------------------------------------------------------
// Cuadratura
// --------------------------------------------------------------------------
function contarPorEstado_(estados) {
  const por = {};
  ESTADOS_PUBLICADOS.forEach((e) => { por[e] = 0; });
  estados.forEach((e) => { por[e] = (por[e] || 0) + 1; });
  return por;
}
/** total = pendiente + en_curso + a_tiempo + con_atraso + vencido + anulado (regla 10). */
function cuadratura(estados) {
  const publicados = estados.filter((e) => e !== 'borrador');
  const por = contarPorEstado_(publicados);
  const suma = ESTADOS_PUBLICADOS.reduce((a, e) => a + por[e], 0);
  const desconocidos = publicados.filter((e) => ESTADOS_PUBLICADOS.indexOf(e) === -1);
  return {
    total: publicados.length,
    por_estado: por,
    suma,
    borradores_fuera_del_total: estados.length - publicados.length,
    cuadra: suma === publicados.length && desconocidos.length === 0
  };
}

// --------------------------------------------------------------------------
// Utilidades numéricas
// --------------------------------------------------------------------------
function promedio_(xs) { return xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null; }
function r2(x) { return x === null || x === undefined ? null : Math.round(x * 100) / 100; }
function mostrar(x) { return x === null || x === undefined ? null : Math.round(x); }
function semaforo(pct, config) {
  if (pct === null || pct === undefined) return 'sin_medicion';
  const s = (config || CONFIG_DEFECTO).semaforo;
  const v = s.base === 'mostrado' ? Math.round(pct) : pct;
  if (v >= s.verde_desde) return 'verde';
  if (v >= s.amarillo_desde) return 'amarillo';
  return 'rojo';
}

function contexto_(entrada) {
  const e = entrada || {};
  const cfg = configurar(e.config);
  const personas = e.personas || [];
  const personasPorId = {};
  personas.forEach((p) => { personasPorId[p.id] = p; });
  const q = typeof e.periodo === 'string' ? periodoPorId(e.periodo) : e.periodo;
  if (!q) throw new Error('Período inválido: ' + e.periodo);
  const hoy = dia(e.hoy) || q.fin;
  // Cerrada: se mira el fin del último día (corte fijo, propuesta B5). Abierta: el día de hoy.
  const cerrada = e.cerrada === true || hoy > q.fin;
  const corte = cerrada ? q.fin : hoy;
  return {
    cfg, personas, personasPorId, q, hoy, corte, cerrada,
    feriados: feriadosSet_(e.feriados),
    compromisos: e.compromisos || [],
    funciones: e.funciones || [],
    registros: e.registros || [],
    asistencia: e.asistencia || {}
  };
}

// --------------------------------------------------------------------------
// 8.1 Componente Compromisos
// --------------------------------------------------------------------------
function bloqueoExcluye_(c, personaId, ctx) {
  const b = (c.bloqueos || []).find((x) => x && x.responsable_id === personaId && dia(x.validado_en) && dia(x.validado_en) <= ctx.corte);
  if (!b) return { excluye: false };
  if (ctx.cfg.bloqueo_propio_equipo === 'no_validar') {
    const quien = ctx.personasPorId[b.bloqueado_por_id];
    if (quien && quien.jefatura_id === personaId) return { excluye: false, aviso: 'bloqueo por alguien de su propio equipo: sigue contando' };
  }
  return { excluye: true, bloqueado_por_id: b.bloqueado_por_id };
}

/** Lista de compromisos del mes para una persona, con su estado y si entra o no al cálculo. */
function esFija_(c) { return c.tipo === 'fija'; }
function compromisosDePersona_(personaId, ctx, tipo) {
  const filas = [];
  ctx.compromisos.forEach((c) => {
    if (principales_(c).indexOf(personaId) === -1) return;
    if (tipo === 'fija' && !esFija_(c)) return;
    if (tipo === 'variable' && esFija_(c)) return;
    if (motivoBorrador(c, ctx.personasPorId)) return; // borrador: fuera del total (regla 10)
    const qc = periodoQueCuenta(c, ctx.corte);
    if (!qc || qc.id !== ctx.q.id) return;
    const est = estadoEn(c, ctx.corte, { finDelDia: ctx.cerrada, config: ctx.cfg, personasPorId: ctx.personasPorId, feriados: ctx.feriados });
    const fila = { compromiso: idDe_(c), estado: est.estado, fecha_limite: est.fecha_limite || fechaVigenteEn(c, ctx.corte),
      fecha_cierre_real: dia(c.fecha_cierre_real) || null, reprogramaciones: reprogAprobadas_(c, ctx.corte).length, tipo: esFija_(c) ? 'fija' : 'variable' };
    if (est.motivo) fila.motivo = est.motivo;
    if (est.estado === 'anulado') { fila.en_calculo = false; fila.fuera = 'anulado'; }
    else if (ESTADOS_EN_CALCULO.indexOf(est.estado) === -1 && ctx.cfg.pendientes_del_periodo !== 'cuentan') { fila.en_calculo = false; fila.fuera = 'aun_no_vence'; }
    else {
      const b = bloqueoExcluye_(c, personaId, ctx);
      if (b.aviso) fila.aviso = b.aviso;
      if (b.excluye) { fila.en_calculo = false; fila.fuera = 'bloqueado'; fila.bloqueado_por_id = b.bloqueado_por_id; }
      // Abierta y aún dentro del plazo: cuenta 0 hasta que se cumpla (lo cumplido sobre todo lo del mes).
      else { fila.en_calculo = true; fila.puntaje = ESTADOS_EN_CALCULO.indexOf(est.estado) === -1 ? 0 : ctx.cfg.puntajes[est.estado]; }
    }
    filas.push(fila);
  });
  // «Primero lo que falló»: vencidos y con atraso arriba (sección 9).
  const orden = { vencido: 0, cumplido_con_atraso: 1, cumplido_a_tiempo: 2, en_curso: 3, pendiente: 4, anulado: 5 };
  filas.sort((a, b) => (orden[a.estado] - orden[b.estado]) || (a.fecha_limite < b.fecha_limite ? -1 : 1));
  return filas;
}

/** tipo: undefined (todas), 'fija' o 'variable' (2026-12-17: las dos partes del %). */
function componenteCompromisos(personaId, entradaOCtx, tipo) {
  const ctx = entradaOCtx && entradaOCtx.cfg ? entradaOCtx : contexto_(entradaOCtx);
  const filas = compromisosDePersona_(personaId, ctx, tipo);
  const enCalculo = filas.filter((f) => f.en_calculo);
  const fuera = filas.filter((f) => !f.en_calculo);
  const cuad = cuadratura(filas.map((f) => f.estado));
  const motivosFuera = {};
  fuera.forEach((f) => { motivosFuera[f.fuera] = (motivosFuera[f.fuera] || 0) + 1; });
  cuad.en_calculo = enCalculo.length;
  cuad.fuera_del_calculo = fuera.length;
  cuad.fuera_por_motivo = motivosFuera;
  cuad.cuadra = cuad.cuadra && enCalculo.length + fuera.length === cuad.total;
  const n = enCalculo.length;
  const pct = n >= Math.max(1, ctx.cfg.minimo_items_componente) ? promedio_(enCalculo.map((f) => f.puntaje)) : null;
  return { pct, n, sin_datos: pct === null, filas, cuadratura: cuad };
}

// --------------------------------------------------------------------------
// 8.2 Componente Funciones
// --------------------------------------------------------------------------
function ocurrenciasSemanales_(f, q, feriados) {
  const dias = diasDe_(q).filter((d) => esHabil(d, feriados));
  if (f.dia_semana) return dias.filter((d) => diaSemana(d) === Number(f.dia_semana)).length;
  // Sin día fijo: semanas (lunes a domingo) con al menos un día hábil dentro del mes.
  const semanas = new Set(dias.map((d) => sumarDias(d, -((diaSemana(d) + 6) % 7))));
  return semanas.size;
}
function cantidadRegistrada_(registros, funcionId, personaId, periodos) {
  return registros
    .filter((r) => r.funcion_id === funcionId && (!r.persona_id || r.persona_id === personaId) && periodos.indexOf(idPeriodo(r.periodo_id)) !== -1)
    .reduce((a, r) => a + (Number(r.cantidad) || 0), 0);
}
/** Meta y períodos que suman para una función en el mes; null = no se evalúa (con motivo). */
function metaDeFuncion_(f, ctx) {
  const q = ctx.q;
  if (f.meta === null || f.meta === undefined || f.meta === '') return { evalua: false, motivo: 'meta por definir' };
  if (!(Number(f.meta) > 0)) return { evalua: false, motivo: 'meta inválida' };
  if (f.aprobada_por_director === false) return { evalua: false, motivo: 'no aprobada por el Director' };
  if (f.vigente_desde && dia(f.vigente_desde) > q.fin) return { evalua: false, motivo: 'aún no vigente' };
  const meta = Number(f.meta);
  switch (f.frecuencia) {
    // El mes tiene dos quincenas: la meta quincenal se cumple dos veces.
    case 'quincenal': return { evalua: true, meta: meta * 2, periodos: [q.id] };
    case 'semanal': {
      const veces = ocurrenciasSemanales_(f, q, ctx.feriados);
      if (!veces) return { evalua: false, motivo: 'sin días hábiles para la función en el mes' };
      return { evalua: true, meta: meta * veces, periodos: [q.id], ocurrencias: veces };
    }
    case 'mensual': {
      return { evalua: true, meta, periodos: [q.id] };
    }
    default: return { evalua: false, motivo: 'frecuencia no admitida: ' + f.frecuencia, error: true };
  }
}
function puntualidad_(personaId, ctx) {
  const porPeriodo = ctx.asistencia[personaId] || {};
  const a = porPeriodo[ctx.q.id] || Object.keys(porPeriodo).filter((k) => idPeriodo(k) === ctx.q.id).map((k) => porPeriodo[k])[0];
  if (!a || !(Number(a.dias_trabajados) > 0)) return null;
  return Math.min(Number(a.dias_a_tiempo) / Number(a.dias_trabajados), 1) * 100;
}
function componenteFunciones(personaId, entradaOCtx) {
  const ctx = entradaOCtx && entradaOCtx.cfg ? entradaOCtx : contexto_(entradaOCtx);
  const filas = [];
  ctx.funciones.filter((f) => f.persona_id === personaId).forEach((f) => {
    const m = metaDeFuncion_(f, ctx);
    if (!m.evalua) { filas.push({ funcion: f.id, nombre: f.nombre, evalua: false, motivo: m.motivo, error: !!m.error }); return; }
    const realizado = cantidadRegistrada_(ctx.registros, f.id, personaId, m.periodos);
    const fila = { funcion: f.id, nombre: f.nombre, evalua: true, meta: m.meta, realizado, logro: Math.min(realizado / m.meta, 1) * 100 };
    if (m.ocurrencias) fila.ocurrencias = m.ocurrencias;
    filas.push(fila);
  });
  if (ctx.cfg.puntualidad_propia) {
    const p = puntualidad_(personaId, ctx);
    filas.push(p === null
      ? { funcion: 'puntualidad', nombre: 'Puntualidad propia', evalua: false, motivo: 'sin datos de asistencia' }
      : { funcion: 'puntualidad', nombre: 'Puntualidad propia', evalua: true, logro: p });
  }
  const medidas = filas.filter((f) => f.evalua);
  const n = medidas.length;
  const pct = n >= Math.max(1, ctx.cfg.minimo_items_componente) ? promedio_(medidas.map((f) => f.logro)) : null;
  return { pct, n, sin_datos: pct === null, filas };
}

// --------------------------------------------------------------------------
// 8.3 Componente Equipo (solo el equipo DIRECTO, propuesta B12)
// --------------------------------------------------------------------------
function equipoDe(personaId, personas) {
  return (personas || []).filter((p) => p.jefatura_id === personaId && p.activo !== false);
}
function componenteEquipo(personaId, entradaOCtx) {
  const ctx = entradaOCtx && entradaOCtx.cfg ? entradaOCtx : contexto_(entradaOCtx);
  const integrantes = equipoDe(personaId, ctx.personas).map((e) => {
    const comp = componenteCompromisos(e.id, ctx);
    const punt = puntualidad_(e.id, ctx);
    const disponibles = [comp.pct, punt].filter((x) => x !== null);
    return { persona_id: e.id, nombre: e.nombre, pct_compromisos: comp.pct, n_compromisos: comp.n, puntualidad: punt,
      pct_persona: promedio_(disponibles), sin_datos: !disponibles.length };
  });
  const medidos = integrantes.filter((i) => !i.sin_datos);
  const n = medidos.length;
  const pct = n >= Math.max(1, ctx.cfg.minimo_items_componente) ? promedio_(medidos.map((i) => i.pct_persona)) : null;
  return { pct, n, sin_datos: pct === null, integrantes };
}

// --------------------------------------------------------------------------
// 8.4 Total
// --------------------------------------------------------------------------
/** componentes = { compromisos: pct|null, funciones: pct|null, equipo: pct|null }. */
function combinar(componentes, config) {
  const cfg = config && config.pesos ? config : configurar(config);
  const claves = ['compromisos', 'funciones', 'equipo'];
  const disp = claves.filter((k) => componentes[k] !== null && componentes[k] !== undefined);
  if (!disp.length) return { pct_total: null, pct_total_mostrado: null, semaforo: 'sin_medicion', sin_medicion: true, pesos_normalizados: {} };
  const sumaPesos = disp.reduce((a, k) => a + cfg.pesos[k], 0);
  const pesos = {};
  disp.forEach((k) => { pesos[k] = cfg.pesos[k] / sumaPesos; });
  const total = disp.reduce((a, k) => a + pesos[k] * componentes[k], 0);
  return { pct_total: total, pct_total_mostrado: mostrar(total), semaforo: semaforo(total, cfg), sin_medicion: false, pesos_normalizados: pesos };
}

/**
 * Fórmula 'fijas_variables' (D2 A): promedio simple del % de las tareas fijas
 * y del % de las variables. Sin fijas medidas, el final es el de variables (y
 * al revés); sin ninguna, sin medición.
 */
function combinarFijasVariables(partes, config) {
  const cfg = config && config.pesos ? config : configurar(config);
  const disp = ['fijas', 'variables'].filter((k) => partes[k] !== null && partes[k] !== undefined);
  if (!disp.length) return { pct_total: null, pct_total_mostrado: null, semaforo: 'sin_medicion', sin_medicion: true, pesos_normalizados: {} };
  const pesos = {};
  disp.forEach((k) => { pesos[k] = 1 / disp.length; });
  const total = disp.reduce((a, k) => a + partes[k], 0) / disp.length;
  return { pct_total: total, pct_total_mostrado: mostrar(total), semaforo: semaforo(total, cfg), sin_medicion: false, pesos_normalizados: pesos };
}

function resultadoPersona(personaId, entradaOCtx) {
  const ctx = entradaOCtx && entradaOCtx.cfg ? entradaOCtx : contexto_(entradaOCtx);
  const comp = componenteCompromisos(personaId, ctx);
  const fij = componenteCompromisos(personaId, ctx, 'fija');
  const vari = componenteCompromisos(personaId, ctx, 'variable');
  const func = componenteFunciones(personaId, ctx);
  const equi = componenteEquipo(personaId, ctx);
  const total = ctx.cfg.formula === 'fijas_variables'
    ? combinarFijasVariables({ fijas: fij.pct, variables: vari.pct }, ctx.cfg)
    : combinar({ compromisos: comp.pct, funciones: func.pct, equipo: equi.pct }, ctx.cfg);
  return {
    persona_id: personaId,
    periodo_id: ctx.q.id,
    provisional: !ctx.cerrada,
    corte: ctx.corte,
    formula: ctx.cfg.formula,
    pct_compromisos: comp.pct, pct_funciones: func.pct, pct_equipo: equi.pct,
    pct_fijas: fij.pct, pct_variables: vari.pct,
    pct_total: total.pct_total, pct_total_mostrado: total.pct_total_mostrado,
    semaforo: total.semaforo, sin_medicion: total.sin_medicion,
    pesos_normalizados: total.pesos_normalizados,
    n: { compromisos: comp.n, funciones: func.n, equipo: equi.n, fijas: fij.n, variables: vari.n },
    vencidos: comp.filas.filter((f) => f.estado === 'vencido').length,
    cuadratura: comp.cuadratura,
    // detalle_json (5.8): lo que entró al cálculo, para reproducirlo.
    detalle: { compromisos: comp.filas, funciones: func.filas, equipo: equi.integrantes, config: ctx.cfg }
  };
}

// --------------------------------------------------------------------------
// Tablero (sección 9) con cuadratura doble (propuesta A1)
// --------------------------------------------------------------------------
function tablero(entrada) {
  const ctx = contexto_(entrada);
  const errores = [];
  // Barra global: compromisos ÚNICOS del mes.
  const estadosUnicos = [];
  let asignaciones = 0;
  let compartidos = 0;
  ctx.compromisos.forEach((c) => {
    if (motivoBorrador(c, ctx.personasPorId)) return;
    const qc = periodoQueCuenta(c, ctx.corte);
    if (!qc || qc.id !== ctx.q.id) return;
    estadosUnicos.push(estadoEn(c, ctx.corte, { finDelDia: ctx.cerrada, config: ctx.cfg, personasPorId: ctx.personasPorId, feriados: ctx.feriados }).estado);
    const np = principales_(c).length;
    asignaciones += np;
    if (np > 1) compartidos++;
  });
  const unicos = cuadratura(estadosUnicos);
  if (!unicos.cuadra) errores.push('La barra global no cuadra: ' + unicos.suma + ' ≠ ' + unicos.total);

  // Asignaciones: una fila por responsable (las tarjetas suman esto, no los únicos).
  const responsables = new Set();
  ctx.compromisos.forEach((c) => principales_(c).forEach((id) => responsables.add(id)));
  let filasAsignacion = 0;
  const porPersona = {};
  responsables.forEach((id) => {
    const comp = componenteCompromisos(id, ctx);
    porPersona[id] = comp;
    filasAsignacion += comp.cuadratura.total;
    if (!comp.cuadratura.cuadra) errores.push('No cuadra la persona ' + id);
  });
  if (filasAsignacion !== asignaciones) errores.push('Asignaciones: ' + filasAsignacion + ' en las personas ≠ ' + asignaciones + ' en los compromisos');

  const anteriores = entrada.anteriores || {};
  const tarjetas = ctx.personas.filter((p) => p.es_jefatura && p.activo !== false).map((p) => {
    const r = resultadoPersona(p.id, ctx);
    if (!r.cuadratura.cuadra) errores.push('No cuadra ' + (p.nombre || p.id));
    const prev = anteriores[p.id];
    return {
      persona_id: p.id, nombre: p.nombre, area: p.area || '',
      pct_fijas: r.pct_fijas, pct_variables: r.pct_variables,
      pct_total: r.pct_total, pct_total_mostrado: r.pct_total_mostrado, semaforo: r.semaforo, sin_medicion: r.sin_medicion,
      diferencia: prev !== undefined && prev !== null && r.pct_total !== null ? mostrar(r.pct_total) - mostrar(prev) : null,
      vencidos: r.vencidos, n: r.n, resultado: r
    };
  });
  // Responsables que tienen compromisos pero no tarjeta (p. ej. el Director): se informan para que nadie los busque.
  const sinTarjeta = Array.from(responsables).filter((id) => !tarjetas.some((t) => t.persona_id === id) && porPersona[id].cuadratura.total > 0)
    .map((id) => ({ persona_id: id, nombre: (ctx.personasPorId[id] && ctx.personasPorId[id].nombre) || id, compromisos: porPersona[id].cuadratura.total }));

  return {
    periodo: ctx.q, provisional: !ctx.cerrada, corte: ctx.corte,
    cuadratura: {
      unicos,
      asignaciones: { total: asignaciones, compartidos, en_personas: filasAsignacion },
      leyenda: unicos.total + ' compromisos · ' + asignaciones + ' asignaciones (' + compartidos + ' compartidos)'
    },
    tarjetas, responsables_sin_tarjeta: sinTarjeta,
    publicable: errores.length === 0, errores
  };
}

// --------------------------------------------------------------------------
// 8.6 Trimestre
// --------------------------------------------------------------------------
/** resultados = resultados CERRADOS (congelados) de una persona; solo los con medición del trimestre. */
function promedioTrimestral(resultados, idTrimestre, config) {
  const cfg = configurar(config);
  const ids = periodosDelTrimestre(idTrimestre).map((q) => q.id);
  const validos = (resultados || []).filter((r) => ids.indexOf(r.periodo_id) !== -1 && !r.provisional && r.pct_total !== null && r.pct_total !== undefined);
  if (!validos.length) return { pct: null, meses: 0, sin_medicion: true };
  let pct;
  if (cfg.promedio_trimestral === 'ponderado') {
    const peso = (r) => (r.n ? (r.n.compromisos || 0) + (r.n.funciones || 0) + (r.n.equipo || 0) : 1) || 1;
    const sp = validos.reduce((a, r) => a + peso(r), 0);
    pct = validos.reduce((a, r) => a + peso(r) * r.pct_total, 0) / sp;
  } else {
    pct = promedio_(validos.map((r) => r.pct_total));
  }
  return { pct, pct_mostrado: mostrar(pct), meses: validos.length, sin_medicion: false };
}

module.exports = {
  ESTADOS, ESTADOS_PUBLICADOS, ESTADOS_EN_CALCULO, CONFIG_DEFECTO,
  configurar,
  // fechas
  dia, sumarDias, diaSemana, esHabil, periodoDe, periodoPorId, idPeriodo, periodoSiguiente, periodoAnterior, trimestreDe, periodosDelTrimestre,
  fechaDesdePlazo,
  // tareas fijas
  REGLAS_FIJAS, fechasDePlantilla, describirRegla, validarRegla,
  // compromisos
  fechaOriginal, fechaVigenteEn, motivoBorrador, estadoEn, periodoQueCuenta, cuadratura,
  // cálculo
  componenteCompromisos, componenteFunciones, componenteEquipo, equipoDe, combinar, combinarFijasVariables, semaforo, resultadoPersona, tablero, promedioTrimestral,
  r2, mostrar
};
