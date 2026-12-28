'use strict';

/**
 * correosPermitidos.js — QUÉ CORREOS SALEN DE SIGSO (2026-12-23, pedido del dueño).
 *
 * Solo salen dos: los de Cumplimiento de jefaturas (eventos CMP_…) y la
 * invitación del podcast (PODCAST_…). Todo lo demás queda apagado aquí, en un
 * solo lugar; la campana de SIGSO sigue funcionando igual.
 *
 * Quien manda por fuera de notificaciones.js (Resend directo) también pregunta
 * aquí: lo vigila backend/test/correos-permitidos.test.js.
 *
 * 2026-12-28: también los datos de acceso que la administración manda a mano desde
 * Credenciales › Claves de SIGSO (ACCESO_SIGSO). El de recuperar la clave sigue apagado.
 *
 * SIGSO_CORREOS_PERMITIDOS cambia la lista sin tocar código: prefijos separados
 * por coma, o «*» para que vuelvan a salir todos.
 */
const PREFIJOS = ['CMP_', 'PODCAST_', 'ACCESO_SIGSO'];

function prefijos_() {
  const v = String(process.env.SIGSO_CORREOS_PERMITIDOS || '').trim();
  return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : PREFIJOS;
}
function correoPermitido(evento) {
  const ev = String(evento || '');
  return prefijos_().some((p) => p === '*' || ev.indexOf(p) === 0);
}

module.exports = { correoPermitido, PREFIJOS };
