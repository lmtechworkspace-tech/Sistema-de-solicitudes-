'use strict';

/** Al desplegar, el servidor se apaga en segundos aunque haya pantallas abiertas, y termina lo que estaba a medias. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { apagar } = require('../server/apagado');

const pedir = (puerto, ruta, agent) => new Promise((ok, mal) => http.get({ port: puerto, host: '127.0.0.1', path: ruta, agent }, (r) => { let t = ''; r.on('data', (d) => { t += d; }).on('end', () => ok(t)); }).on('error', mal));
const levantar = (demora) => new Promise((ok) => {
  const s = http.createServer((req, res) => { if (req.url === '/nunca') return; setTimeout(() => res.end('hecho'), req.url === '/lento' ? demora : 0); });
  s.keepAliveTimeout = 600000;
  s.listen(0, '127.0.0.1', () => ok(s));
});

test('con conexiones abiertas y un envío a medias, termina el envío y se apaga enseguida', async () => {
  const s = await levantar(700), agent = new http.Agent({ keepAlive: true }), puerto = s.address().port;
  await Promise.all([pedir(puerto, '/', agent), pedir(puerto, '/', agent)]);
  const lento = pedir(puerto, '/lento', agent);
  await new Promise((r) => setTimeout(r, 100));
  const t = Date.now();
  await new Promise((salir) => apagar(s, { salir }));
  assert.equal(await lento, 'hecho');
  assert.ok(Date.now() - t < 2500, 'tardó ' + (Date.now() - t));
  agent.destroy();
});

test('una petición que nunca termina no deja SIGSO caído: se corta al llegar al tope', async () => {
  const s = await levantar(0), t = Date.now();
  const p = pedir(s.address().port, '/nunca').catch(() => 'cortada');
  await new Promise((r) => setTimeout(r, 100));
  await new Promise((salir) => apagar(s, { salir, topeMs: 500 }));
  assert.equal(await p, 'cortada');
  assert.ok(Date.now() - t < 2500);
});
