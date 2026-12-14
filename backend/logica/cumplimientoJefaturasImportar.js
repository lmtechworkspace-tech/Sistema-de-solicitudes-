'use strict';

/**
 * cumplimientoJefaturasImportar.js — análisis PURO de la importación única de
 * los compromisos abiertos de Minutas (formato de
 * documentacion/modulo-cumplimiento-jefaturas/paquete/data/compromisos_abiertos.json).
 *
 * No escribe nada: dice qué se crearía, en qué estado, qué se rechaza (con
 * motivo) y qué avisar ANTES de cargar (acción `importarCompromisos`, SPEC §11):
 *  - borrador: sin fecha, o con un responsable principal sin cuenta (regla 2);
 *  - rechazado: responsable genérico o inexistente, o más de 2 principales;
 *  - avisos: vence antes de la fecha de carga (quedaría vencido al instante),
 *    posibles duplicados (regla 8), notas que piden crear otro compromiso,
 *    y que el JSON no calce con su propio `conteo`.
 */

const M = require('./cumplimientoJefaturasMotor');

const GENERICOS = /^(encargados?|todos|jefes? de departamento|jefaturas?|equipo|varios)$/i;

function palabras_(t) {
  return new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9ñ]+/).filter((w) => w.length > 4));
}
function parecido_(a, b) {
  const A = palabras_(a);
  const B = palabras_(b);
  const inter = Array.from(A).filter((w) => B.has(w)).length;
  const union = A.size + B.size - inter;
  return union ? inter / union : 0;
}

/**
 * opciones: { personas: [{ id, nombre, tiene_cuenta }], hoy, umbral_duplicado (0,5) }.
 */
function analizarImportacion(json, opciones) {
  const o = opciones || {};
  const cfg = M.configurar(o.config);
  const personasPorId = {};
  (o.personas || []).forEach((p) => { personasPorId[p.id] = p; });
  const hoy = M.dia(o.hoy);
  const umbral = o.umbral_duplicado || 0.5;
  const lista = (json && json.compromisos) || [];

  const filas = [];
  const avisos = [];
  const codigos = new Set();

  lista.forEach((c) => {
    const fila = { codigo: c.codigo, texto: c.texto, fecha_limite: c.fecha_limite || null };
    const principales = (c.responsables_principales || []).map((r) => (typeof r === 'object' ? r : { id: r }));
    if (!c.codigo || codigos.has(c.codigo)) { fila.resultado = 'rechazado'; fila.motivo = c.codigo ? 'código repetido' : 'sin código'; filas.push(fila); return; }
    codigos.add(c.codigo);
    if (!String(c.texto || '').trim()) { fila.resultado = 'rechazado'; fila.motivo = 'sin texto'; filas.push(fila); return; }
    const genericos = principales.filter((r) => GENERICOS.test(String(r.nombre || '').trim()));
    if (genericos.length) { fila.resultado = 'rechazado'; fila.motivo = 'responsable genérico: ' + genericos.map((r) => r.nombre).join(', '); filas.push(fila); return; }
    if (principales.length > cfg.max_responsables_principales) { fila.resultado = 'rechazado'; fila.motivo = 'más de ' + cfg.max_responsables_principales + ' responsables principales'; filas.push(fila); return; }
    const desconocidos = o.personas ? principales.filter((r) => !personasPorId[r.id]) : [];
    if (desconocidos.length) { fila.resultado = 'rechazado'; fila.motivo = 'persona inexistente: ' + desconocidos.map((r) => r.id).join(', '); filas.push(fila); return; }

    const compromiso = { codigo: c.codigo, responsables_principales: principales.map((r) => r.id), fecha_limite: c.fecha_limite };
    const motivo = M.motivoBorrador(compromiso, o.personas ? personasPorId : null);
    fila.responsables_principales = compromiso.responsables_principales;
    if (motivo) { fila.resultado = 'borrador'; fila.motivo = motivo; }
    else {
      fila.resultado = 'pendiente';
      fila.quincena = M.quincenaDe(c.fecha_limite).id;
      if (hoy && M.dia(c.fecha_limite) < hoy) avisos.push({ codigo: c.codigo, tipo: 'vence_antes_de_cargar', detalle: 'vence el ' + c.fecha_limite + ': al cargarlo el ' + hoy + ' quedaría vencido' });
    }
    if (c.estado && c.estado !== fila.resultado) avisos.push({ codigo: c.codigo, tipo: 'estado_distinto', detalle: 'el archivo dice «' + c.estado + '», al cargar queda «' + fila.resultado + '»' });
    if (c.nota && /crear|separar|fijar fecha|necesita cuenta/i.test(c.nota)) avisos.push({ codigo: c.codigo, tipo: 'nota_pendiente', detalle: c.nota });
    filas.push(fila);
  });

  // Regla 8: posibles duplicados (texto parecido y al menos un responsable en común).
  const vivos = filas.filter((f) => f.resultado !== 'rechazado');
  for (let i = 0; i < vivos.length; i++) {
    for (let j = i + 1; j < vivos.length; j++) {
      const comun = (vivos[i].responsables_principales || []).some((id) => (vivos[j].responsables_principales || []).indexOf(id) !== -1);
      const sim = parecido_(vivos[i].texto, vivos[j].texto);
      if (comun && sim >= umbral) avisos.push({ codigo: vivos[i].codigo, tipo: 'posible_duplicado', detalle: 'parecido a ' + vivos[j].codigo + ' (' + Math.round(sim * 100) + ' %)' });
    }
  }

  const contar = (r) => filas.filter((f) => f.resultado === r).length;
  const resumen = {
    total: lista.length,
    creados: contar('pendiente') + contar('borrador'),
    publicados_pendiente: contar('pendiente'),
    borradores_sin_fecha: filas.filter((f) => f.resultado === 'borrador' && f.motivo === 'sin fecha límite').length,
    borradores_sin_cuenta: filas.filter((f) => f.resultado === 'borrador' && /sin cuenta/.test(f.motivo)).length,
    rechazados: contar('rechazado')
  };
  const conteo = (json && json.conteo) || null;
  if (conteo) {
    if (conteo.total !== undefined && conteo.total !== resumen.total) avisos.push({ tipo: 'conteo_distinto', detalle: 'el archivo declara ' + conteo.total + ' y trae ' + resumen.total });
    if (conteo.con_fecha !== undefined && conteo.con_fecha !== resumen.publicados_pendiente) avisos.push({ tipo: 'conteo_distinto', detalle: 'el archivo declara ' + conteo.con_fecha + ' con fecha y se publicarían ' + resumen.publicados_pendiente });
  }
  // Cuadratura de la carga: lo creado + lo rechazado = lo que traía el archivo.
  resumen.cuadra = resumen.creados + resumen.rechazados === resumen.total;
  return { resumen, filas, avisos };
}

module.exports = { analizarImportacion };
