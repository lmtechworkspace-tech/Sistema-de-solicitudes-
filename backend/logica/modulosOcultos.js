'use strict';

/**
 * modulosOcultos.js — «No ve» para cualquier módulo de la barra (23-12-2026,
 * pedido del dueño: no todos necesitan todos los módulos).
 *
 * Varios módulos no salen de la lista `modulos` de la cuenta: los tienen todos
 * (Mi trabajo, Novedades, Reuniones, Biblioteca), los da el tipo de cuenta
 * (Checklist y Podcast a Gerencia) o la lista propia del módulo (Cumplimiento,
 * Dpto. de Plataformas, Control de trabajadores, las bóvedas). Para poder
 * quitárselos a UNA persona sin tocar esas reglas, la cuenta guarda
 * `modulos_ocultos`: lo que esté ahí no se ve, tenga o no tenga derecho.
 * Solo RESTA: nunca da acceso a nada.
 *
 * El router llama a vetada_ antes de cada acción, así que quitar un módulo
 * también cierra sus acciones en el servidor, no solo el menú. Una acción que
 * comparten dos módulos se cierra cuando la persona no ve NINGUNO de los dos.
 *
 * Sin portón propio, a propósito (se quitan del menú, y nada más):
 *  - mi_trabajo: son las tareas de la propia persona, que además usan otros módulos.
 *  - proyectos, calidad, pausas_coordinacion: cada acción ya revisa integrante, rol o coordinación.
 *  - administracion: se da y se quita con el tipo de cuenta, nunca por aquí.
 */

const { errorForbidden } = require('./errores');
const { parsearListaPortal } = require('./portal');

const OCULTABLES = ['mi_trabajo', 'novedades', 'reuniones', 'cumplimiento_jefaturas', 'checklist', 'proyectos', 'calidad', 'depto_plataformas',
  'control_trabajadores', 'biblioteca', 'respaldo_documental', 'pausas_coordinacion', 'podcast', 'hompy', 'oficina', 'finanzas', 'credenciales'];

const PLAT = ['biblioteca', 'depto_plataformas'];
const COMPARTIDAS = {
  marcarVistoBiblioteca: PLAT, progresoVideoBiblioteca: PLAT, confirmarVistoBiblioteca: PLAT, getMiRutaDepto: PLAT,
  cmpMedirCompromisoMinuta: ['cumplimiento_jefaturas', 'reuniones']
};
const DEPTO = ['getDeptoPlataformas', 'guardarPlataformaDepto', 'cambiarPasoDepto', 'guardarEntregaDepto', 'guardarModuloRutaDepto', 'marcarModuloDepto',
  'habilitarDepto', 'guardarProcedimientoDepto', 'guardarTareaDepto', 'guardarBitacoraDepto', 'guardarNotaDepto', 'guardarObservacionDepto',
  'guardarMiembroDepto', 'guardarMigracionDepto'];
const PATRONES = [
  [/^cmp[A-Z]/, ['cumplimiento_jefaturas']],
  [/MigTrab/, ['control_trabajadores']],
  [/Encargos?$/, ['control_trabajadores']],
  [/Biblioteca$/, ['biblioteca']],
  [/(Plataformas|Plat)$/, PLAT],
  [/Novedad(es)?$/, ['novedades']],
  [/Minuta(s|Semanal|DesdePlantilla)?$|^listarReunionesTodas$/, ['reuniones']],
  [/Checklists?$/, ['checklist']],
  [/^respaldo[A-Z]/, ['respaldo_documental']],
  [/^podcast[A-Z]/, ['podcast']],
  [/^hompy[A-Z]/, ['hompy']],
  [/Oficina(Virtual)?$/, ['oficina']],
  [/^finanzas[A-Z]/, ['finanzas']],
  [/^cred[A-Z][a-z]/, ['credenciales']]
];

/** Módulos dueños de una acción; [] si no tiene portón. */
function duenos_(accion) {
  if (Object.prototype.hasOwnProperty.call(COMPARTIDAS, accion)) return COMPARTIDAS[accion];
  if (DEPTO.indexOf(accion) !== -1) return ['depto_plataformas'];
  // rrhhPlataformas es un informe de Recursos Humanos, no del departamento.
  if (/^rrhh/.test(accion)) return [];
  const p = PATRONES.find((x) => x[0].test(accion));
  return p ? p[1] : [];
}

function ocultosDe_(cuenta) {
  return parsearListaPortal(cuenta && cuenta.modulos_ocultos).filter((m) => OCULTABLES.indexOf(m) !== -1);
}

/** Respuesta de rechazo si la acción es de un módulo que se le quitó a la persona; null si puede seguir. */
function vetada_(accion, contexto) {
  const ocultos = (contexto && contexto.modulos_ocultos) || [];
  if (!ocultos.length) return null;
  const d = duenos_(accion);
  if (!d.length || d.some((m) => ocultos.indexOf(m) === -1)) return null;
  return errorForbidden('No tienes este módulo activado. Pídelo a la administración de SIGSO.');
}

module.exports = { OCULTABLES, duenos_, ocultosDe_, vetada_ };
