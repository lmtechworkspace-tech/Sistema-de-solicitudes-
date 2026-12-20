'use strict';

/**
 * bibliotecaClasificacion.js — Las tres preguntas de cada video (fase 1, 20-12-2026).
 *
 * Antes cada material se filtraba por cuatro listas que se pisaban (Empresa, Tipo, Grupo,
 * Formato) y un «Para quién» escrito a mano (39 textos distintos). Ahora cada video responde
 * siempre lo mismo, con listas cerradas:
 *   1. Marca: de qué marca es (GDE, Gestión Integral, HomePymes Digital, AyB, Vida de
 *      Contratistas). «Interno» deja de ser una marca: es un uso.
 *   2. Para qué sirve: Vender, Capacitar, Resolver una duda, Redes sociales o Proceso interno.
 *   3. Para quién: Gerencia o mandante, Contratista, Supervisor de terreno, Prevención y
 *      RR.HH., Usuario del portal, Equipo interno o Público en redes.
 * El rubro (construcción, agrícola…) va aparte, como etiqueta.
 *
 * Lo guardado en BIBLIOTECA_MATERIAL (marca, uso, para_quien, rubro) manda. Si no hay nada
 * guardado, se propone a partir de lo que ya existe (empresa, tipo, público, grupo, código) y
 * quien administra revisa y confirma en Configuración › Clasificación.
 */

const { leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const MARCAS = [['gde', 'GDE'], ['gi', 'Gestión Integral'], ['hp', 'HomePymes Digital'], ['ayb', 'AyB'], ['vdc', 'Vida de Contratistas']];
const USOS = [['vender', 'Vender'], ['capacitar', 'Capacitar'], ['duda', 'Resolver una duda'], ['redes', 'Redes sociales'], ['interno', 'Proceso interno']];
const PARA_QUIEN = [['mandante', 'Gerencia o mandante'], ['contratista', 'Contratista'], ['supervisor', 'Supervisor de terreno'],
  ['prevencion', 'Prevención y RR.HH.'], ['usuario', 'Usuario del portal'], ['equipo', 'Equipo interno'], ['redes', 'Público en redes']];
const RUBROS = [['construccion', 'Construcción'], ['agricola', 'Agrícola'], ['retail', 'Comercio y retail'], ['transporte', 'Transporte y logística'],
  ['aseo', 'Aseo y seguridad'], ['gastronomia', 'Gastronomía y hotelería'], ['municipal', 'Municipal']];

const mapa_ = (l) => Object.fromEntries(l);
const NOMBRE = { marca: mapa_(MARCAS), uso: mapa_(USOS), para_quien: mapa_(PARA_QUIEN), rubro: mapa_(RUBROS) };
const valido_ = (campo, v) => Object.prototype.hasOwnProperty.call(NOMBRE[campo], v);
const sinTildes_ = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// --- Propuestas a partir de lo que ya existe -----------------------------------------------
function marcaPropuesta_(m) {
  const e = String(m.empresa || ''), c = String(m.codigo || '').toUpperCase();
  if (e === 'GDE' || c.startsWith('GDE')) return 'gde';
  if (e === 'HomePymes Digital' || c.startsWith('HP')) return 'hp';
  if (e === 'AyB' || c.startsWith('AYB')) return 'ayb';
  if (e === 'Vida de Contratistas' || c.startsWith('COM')) return 'vdc';
  // Lo interno toma la marca de su contenido; si es de RLD en general, Gestión Integral.
  if (/\bgde\b/.test(sinTildes_([m.publico, m.titulo, m.grupo].join(' ')))) return 'gde';
  return 'gi';
}
function usoPropuesto_(m) {
  const t = String(m.tipo || '');
  if (t === 'redes') return 'redes';
  if (t === 'interno' || m.empresa === 'Interno') return 'interno';
  if (t === 'soporte' || m.parte_de) return 'duda';
  if (t === 'capacitacion' || t === 'curso') return 'capacitar';
  return 'vender';
}
function paraQuienPropuesto_(m, uso) {
  const p = sinTildes_(m.publico);
  if (uso === 'redes' || /redes|pauta/.test(p)) return 'redes';
  if (uso === 'interno' || /intern|equipo|desarroll|direccion|quien capacita|personal nuevo/.test(p)) return 'equipo';
  if (/prevenci|rr\.?\s?hh|recursos humanos/.test(p)) return 'prevencion';
  if (/supervisor|jefe de (obra|terreno)/.test(p)) return 'supervisor';
  if (/usuario|clientes (gde|homepymes)/.test(p)) return 'usuario';
  if (/contratista/.test(p)) return 'contratista';
  if (/mandante|gerencia|constructora|empresa agr|fundo|exportadora|vina|municipal|precon|ecomac/.test(p)) return 'mandante';
  return '';
}
function rubroPropuesto_(m) {
  const p = sinTildes_([m.publico, m.grupo].join(' '));
  if (/constru|precon|ecomac/.test(p)) return 'construccion';
  if (/agricol|fundo|packing|exportadora|vina/.test(p)) return 'agricola';
  if (/retail|comercio/.test(p)) return 'retail';
  if (/transporte|logistica/.test(p)) return 'transporte';
  if (/aseo|seguridad/.test(p)) return 'aseo';
  if (/gastronom|hotel/.test(p)) return 'gastronomia';
  if (/municip/.test(p)) return 'municipal';
  return '';
}
function propuesta_(m) {
  const uso = usoPropuesto_(m);
  return { marca: marcaPropuesta_(m), uso, para_quien: paraQuienPropuesto_(m, uso), rubro: rubroPropuesto_(m) };
}

/** Lo que vale para un material: lo guardado si es válido; si no, la propuesta. */
function clasificar_(m) {
  const prop = propuesta_(m);
  const elegir = (campo) => (valido_(campo, m[campo]) ? m[campo] : (m[campo] === 'ninguno' && campo === 'rubro' ? '' : prop[campo]));
  const c = { marca: elegir('marca'), uso: elegir('uso'), para_quien: elegir('para_quien'), rubro: elegir('rubro') };
  // Revisada: alguien la confirmó en la pantalla de Clasificación.
  c.revisada = m.clasif_revisada === true || m.clasif_revisada === 'TRUE' || m.clasif_revisada === 'true';
  return c;
}
// Lo que viaja a la pantalla, con los nombres para mostrar.
function publico_(m) {
  const c = clasificar_(m);
  return { marca: c.marca, marca_nombre: NOMBRE.marca[c.marca] || '', uso: c.uso, uso_nombre: NOMBRE.uso[c.uso] || '',
    para_quien: c.para_quien, para_quien_nombre: NOMBRE.para_quien[c.para_quien] || '', rubro: c.rubro, rubro_nombre: NOMBRE.rubro[c.rubro] || '',
    clasif_revisada: c.revisada, vertical: /^\s*9\s*:\s*16/.test(String(m.formato || '')) };
}
// Redes sociales: solo Marketing (y quien administra, o a quien se le dé acceso). Sin decisión
// guardada en «¿Quién ve qué?», un video de redes queda restringido al área de Marketing.
function esRedes_(m) { return clasificar_(m).uso === 'redes'; }

const LISTAS = { marcas: MARCAS, usos: USOS, para_quien: PARA_QUIEN, rubros: RUBROS };

/** Pantalla de Clasificación (quien administra): cada material con lo guardado y lo propuesto. */
function getClasificacion(db, data, contexto) {
  const B = require('./biblioteca');
  if (!B.administra_(db, contexto)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca ordena la clasificación.' };
  const filas = B.materialesTodos_(db).filter((m) => m.estado !== 'RETIRADO').map((m) => {
    const c = clasificar_(m), p = propuesta_(m);
    return { material_id: m.material_id, codigo: m.codigo, titulo: m.titulo, publico: m.publico || '', grupo: m.grupo || '',
      marca: c.marca, uso: c.uso, para_quien: c.para_quien, rubro: c.rubro, revisada: c.revisada,
      propuesta: p, cambia: c.revisada && ['marca', 'uso', 'para_quien', 'rubro'].some((k) => c[k] !== p[k]) };
  }).sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  return { filas, listas: LISTAS, revisadas: filas.filter((f) => f.revisada).length, total: filas.length,
    sin_para_quien: filas.filter((f) => !f.para_quien).length };
}

/** Guardar la clasificación de uno o varios materiales (quien administra). */
function guardarClasificacion(db, data, contexto) {
  const B = require('./biblioteca');
  if (!B.administra_(db, contexto)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca ordena la clasificación.' };
  const items = Array.isArray(data && data.items) ? data.items.slice(0, 500) : [];
  if (!items.length) return { _validationError: true, message: 'No hay cambios para guardar.' };
  const existentes = new Map(leerFilas_(db, 'BIBLIOTECA_MATERIAL', COLUMNAS.BIBLIOTECA_MATERIAL).map((m) => [m.material_id, m]));
  const errores = [];
  const limpios = items.map((it) => {
    const id = String((it && it.material_id) || '');
    if (!existentes.has(id)) { errores.push(id || '(sin id)'); return null; }
    const f = { marca: String(it.marca || ''), uso: String(it.uso || ''), para_quien: String(it.para_quien || ''), rubro: String(it.rubro || '') };
    if (!valido_('marca', f.marca) || !valido_('uso', f.uso)) { errores.push(existentes.get(id).codigo); return null; }
    if (f.para_quien && !valido_('para_quien', f.para_quien)) { errores.push(existentes.get(id).codigo); return null; }
    if (f.rubro && !valido_('rubro', f.rubro)) { errores.push(existentes.get(id).codigo); return null; }
    return { id, f };
  });
  if (errores.length) return { _validationError: true, message: 'Revisa la clasificación de: ' + errores.join(', ') + '.' };
  const sello = { actualizado_por: String(contexto.email || '').toLowerCase(), fecha_actualizacion: new Date().toISOString() };
  limpios.forEach(({ id, f }) => actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', id, Object.assign({
    marca: f.marca, uso: f.uso, para_quien: f.para_quien, rubro: f.rubro || 'ninguno', clasif_revisada: true
  }, sello)));
  return { guardados: limpios.length };
}

module.exports = { clasificar_, propuesta_, publico_, esRedes_, getClasificacion, guardarClasificacion, LISTAS, MARCAS, USOS, PARA_QUIEN, RUBROS };
