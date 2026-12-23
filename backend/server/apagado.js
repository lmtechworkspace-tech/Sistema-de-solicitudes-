'use strict';

/**
 * apagado.js — cierre rápido y ordenado del servidor en cada despliegue.
 *
 * `server.close()` solo deja de aceptar conexiones nuevas: las que el proxy mantiene
 * abiertas con las pantallas de SIGSO seguían vivas y systemd terminaba cortando a los
 * 90 segundos, con SIGSO caído todo ese rato (22-12-2026). Aquí se termina lo que está
 * a medias, se cierra lo que está quieto y, pasado `topeMs`, se corta lo que quede.
 */
function apagar(server, { topeMs = 15000, salir = () => process.exit(0) } = {}) {
  let listo = false;
  const fin = () => { if (listo) return; listo = true; clearInterval(barrido); clearTimeout(tope); salir(); };
  server.prependListener('request', (req, res) => res.setHeader('Connection', 'close'));
  const barrido = setInterval(() => server.closeIdleConnections(), 200);
  const tope = setTimeout(() => { server.closeAllConnections(); fin(); }, topeMs);
  server.close(fin);
  server.closeIdleConnections();
}

module.exports = { apagar };
