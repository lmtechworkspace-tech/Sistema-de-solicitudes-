// Oficina virtual — MODO JUEGO «Guerra de pintura» (2026-12-04, pedido del dueño:
// «modo primera persona donde puedas matar a alguien, solo en el modo juego, y luego revive»).
// En la oficina no se mata: se PINTA. Quien recibe un balazo de pintura cae al
// suelo, y a los 3 segundos revive en otra oficina. Pintar a alguien que también
// está jugando da 3 puntos; pintar a un compañero que trabaja (no juega) da 1 y
// su mono queda manchado 5 segundos. El marcador es del día y lo lleva el servidor.
const A = window.OFICINA_3D;
const { THREE, D, scene, camera, controls, renderer, G, toast, esc, personas3D, fantasmas, mensajeros, remotos, PLANO, centro } = A;
const real = D.modo === 'real';
const bJuego = document.getElementById('bJuego');
const COLORES = ['#ff2d75', '#22c55e', '#3b82f6', '#f59e0b', '#a855f7', '#06b6d4'];
let color = (() => { try { return localStorage.getItem('oficina_color_juego') || COLORES[0]; } catch (e) { return COLORES[0]; } })();
const OJOS = 1.6, GRAV = 16, SALTO = 5.2;

const J = { on: false, bloqueado: false, yaw: 0, pitch: 0, vy: 0, piso: true, caido: false, teclas: new Set(), iniciado: false,
  guardado: null, puntos: 0, marcador: [], ultApuntar: 0, ultTiro: 0, retroceso: 0 };

// ---------- HUD ----------
const hud = document.createElement('div'); hud.className = 'hud'; hud.hidden = true;
hud.innerHTML = `<div class="hud-rojo" id="hRojo"></div><div class="mira" id="hMira"></div>
  <div class="hud-puntos">🎨 Tus puntos hoy<b id="hPuntos">0</b><small id="hInfo"></small></div>
  <div class="hud-marcador" id="hMarcador"><h5>🏆 Marcador del día</h5><ol id="hLista"><li>Nadie ha pintado todavía</li></ol></div>
  <div class="hud-feed" id="hFeed"></div>
  <div class="hud-centro" id="hCentro" hidden></div>
  <div class="hud-ayuda"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> moverte · <kbd>Shift</kbd> correr · <kbd>Espacio</kbd> saltar · clic disparar · <kbd>Esc</kbd> pausa</div>
  <div class="hud-pausa" id="hPausa" hidden></div>`;
document.body.appendChild(hud);
const $ = id => hud.querySelector('#' + id);
function pintarMarcador() {
  const lista = J.marcador;
  $('hLista').innerHTML = lista.length ? lista.map(m => `<li class="${m.clave === A.miClave ? 'yo' : ''}">${esc(m.nombre)} · <b>${m.puntos}</b> <small>(${m.pintados}🎨 ${m.caidas}💥)</small></li>`).join('') : '<li>Nadie ha pintado todavía</li>';
  const mio = lista.find(m => m.clave === A.miClave);
  if (real && mio) J.puntos = mio.puntos;
  $('hPuntos').textContent = J.puntos;
  hud.style.setProperty('--alto-marcador', ($('hMarcador').offsetHeight + 10) + 'px');
}
function feed(html) {
  const d = document.createElement('div'); d.innerHTML = html; $('hFeed').prepend(d);
  while ($('hFeed').children.length > 5) $('hFeed').lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
function centroTexto(b, s, ms) {
  const c = $('hCentro'); c.hidden = false; c.innerHTML = `<b>${b}</b><span>${s || ''}</span>`;
  clearTimeout(c._t); if (ms) c._t = setTimeout(() => { c.hidden = true; }, ms);
}
function pausa(mostrar, inicio = false) {
  const p = $('hPausa'); p.hidden = !mostrar; if (!mostrar) return;
  p.innerHTML = `<div class="caja"><h2>🎨 Guerra de pintura</h2>
    <p>${inicio ? 'Juego de la oficina en primera persona. Nadie sale herido: solo queda manchado.' : 'Juego en pausa.'}</p>
    <ul><li>Pinta a quien también esté jugando: <b>+3</b>. Cae y revive a los 3 segundos.</li>
      <li>Pinta a un compañero que está trabajando: <b>+1</b> (su mono queda manchado un rato).</li>
      <li>Quien recién revive es invencible 2,5 s. El marcador se reinicia cada día.</li>
      ${real ? '' : '<li><i>Vista de ejemplo: ingresa a SIGSO para jugar con tu equipo.</i></li>'}</ul>
    Tu color de pintura<div class="colores">${COLORES.map(c => `<button data-color="${c}" class="${c === color ? 'sel' : ''}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
    <div class="acc"><button class="si" data-jugar>${inicio ? '¡A jugar!' : 'Seguir jugando'}</button><button class="no" data-salir>Salir del juego</button></div></div>`;
}
$('hPausa').addEventListener('click', e => {
  const c = e.target.closest('[data-color]');
  if (c) { color = c.dataset.color; try { localStorage.setItem('oficina_color_juego', color); } catch (er) { /* sin almacenamiento */ } pausa(true, !J.iniciado); pintarArma(); return; }
  if (e.target.closest('[data-jugar]')) { J.iniciado = true; bloquear(); return; }
  if (e.target.closest('[data-salir]')) salir();
});

// ---------- el arma (lanzador de pintura pegado a la cámara) ----------
// Se dibuja siempre encima de todo (depthTest off): así nunca se mete dentro de un escritorio o un muro.
const arma = new THREE.Group();
const sobre = m => { m.material.depthTest = false; m.material.depthWrite = false; m.renderOrder = 999; m.castShadow = false; m.frustumCulled = false; return m; };
const matCuerpo = () => new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.35 });
const matColor = new THREE.MeshStandardMaterial({ color, roughness: 0.35 });
const pieza = (geo, mat, x, y, z) => { const m = sobre(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); arma.add(m); return m; };
pieza(new THREE.BoxGeometry(0.05, 0.06, 0.22), matCuerpo(), 0, 0, 0);                                 // cuerpo
pieza(new THREE.CylinderGeometry(0.012, 0.014, 0.2, 14), matCuerpo(), 0, 0.012, -0.2).rotation.x = Math.PI / 2; // cañón
pieza(new THREE.CylinderGeometry(0.017, 0.017, 0.02, 14), matColor, 0, 0.012, -0.3).rotation.x = Math.PI / 2;  // punta de color
pieza(new THREE.CylinderGeometry(0.03, 0.022, 0.07, 16), matColor, 0, 0.065, -0.02);                 // tolva de pintura
pieza(new THREE.BoxGeometry(0.035, 0.08, 0.04), matCuerpo(), 0, -0.06, 0.06).rotation.x = 0.35;       // empuñadura
arma.scale.setScalar(0.55); arma.position.set(0.12, -0.11, -0.3); arma.visible = false;
function pintarArma() { matColor.color.set(color); document.documentElement.style.setProperty('--color-juego', color); }

// Techo con luces (solo en primera persona: desde arriba la oficina se ve sin techo, como siempre)
const techo = new THREE.Group();
{
  for (const edif of ['', 'rld']) { // una losa por edificio (HomePymes y RLD, el de al lado)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of Object.values(PLANO)) if ((p.edif || '') === edif) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1); }
    if (x0 === Infinity) continue;
    const losa = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1, z1 - z0 + 1), new THREE.MeshBasicMaterial({ color: '#e9e7e2' }));
    losa.rotation.x = Math.PI / 2; losa.position.set((x0 + x1) / 2, A.H - 0.005, (z0 + z1) / 2); techo.add(losa);
  }
  const matLuz = new THREE.MeshBasicMaterial({ color: '#fffdf5' });
  for (const p of Object.values(PLANO)) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.1, (p.x1 - p.x0) * 0.4), Math.min(0.5, (p.z1 - p.z0) * 0.3)), matLuz);
    l.rotation.x = Math.PI / 2; l.position.set((p.x0 + p.x1) / 2, A.H - 0.01, (p.z0 + p.z1) / 2); techo.add(l);
  }
  techo.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
}
// En el juego chocan los muros Y los muebles (en primera persona no se atraviesa un escritorio).
const choque = (x, z) => (A.chocaJuego || A.choca)(x, z);
// Si el mono quedó metido en un mueble (se levantó junto a su escritorio), se busca el lugar libre más cercano.
function liberar(pj) {
  if (!choque(pj.position.x, pj.position.z)) return;
  for (let r = 0.2; r <= 4; r += 0.2) for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
    const x = pj.position.x + Math.cos(a) * r, z = pj.position.z + Math.sin(a) * r;
    if (!choque(x, z) && A.salaEn(x, z)) { pj.position.set(x, 0, z); return; }
  }
}
pintarArma();

// ---------- entrar y salir ----------
const tactil = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
function entrar() {
  if (J.on) return;
  if (tactil || !renderer.domElement.requestPointerLock) { toast('El modo juego es para computador', 'Necesita mouse y teclado'); return; }
  A.detenerTour(true); A.cerrarPanel();
  J.propio = !A.control();
  if (J.propio) A.iniciarControl();
  const c = A.control(); if (!c) return;
  J.on = true; A.fps = true; J.caido = false; J.vy = 0; J.piso = true; J.alto = OJOS; J.inclina = 0;
  J.guardado = { fov: camera.fov, near: camera.near, pos: camera.position.clone(), target: controls.target.clone(), padre: camera.parent };
  controls.enabled = false;
  c.pj.visible = false; c.et.visible = false;
  liberar(c.pj); c.pj.position.y = 0;
  const fw = new THREE.Vector3(Math.sin(c.pj.rotation.y), 0, Math.cos(c.pj.rotation.y));
  J.yaw = Math.atan2(-fw.x, -fw.z); J.pitch = 0;
  camera.fov = 72; camera.updateProjectionMatrix();
  camera.rotation.order = 'YXZ';
  if (!camera.parent) scene.add(camera);
  camera.add(arma); arma.visible = true;
  scene.add(techo);
  c.externo = mover;
  A.murosSolidos();
  document.body.classList.add('jugando'); hud.hidden = false; bJuego.classList.add('on');
  pintarMarcador(); pausa(true, true);
  if (real) A.enviar({ estado: estadoAhora() }).catch(() => {});
}
function salir() {
  if (!J.on) return;
  J.on = false; A.fps = false; J.teclas.clear(); J.bloqueado = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const c = A.control();
  camera.remove(arma); arma.visible = false; scene.remove(techo);
  for (const el of document.querySelectorAll('.fps-lejos')) el.classList.remove('fps-lejos');
  if (J.guardado.padre !== camera.parent && !J.guardado.padre) scene.remove(camera);
  camera.fov = J.guardado.fov; camera.updateProjectionMatrix();
  camera.rotation.set(0, 0, 0);
  controls.enabled = true;
  document.body.classList.remove('jugando'); hud.hidden = true; bJuego.classList.remove('on'); pausa(false);
  for (const n of pintados.values()) revivirNpc(n);
  if (c) {
    c.externo = null; c.pj.visible = true; c.et.visible = true; c.pj.position.y = 0; c.pj.rotation.x = 0;
    // vuelve a la vista de siempre, desde arriba, a una distancia cómoda
    controls.target.copy(c.pj.position).setY(1);
    camera.position.copy(c.pj.position).setY(14);
    controls.update();
    A.volarA(c.pj.position.clone().setY(1), A.DIST_MOVERME || 16, 0.9);
    if (J.propio) A.iniciarControl(); // lo había empezado el juego: se termina igual
  }
  if (real && A.control()) A.enviar({ estado: estadoAhora() }).catch(() => {});
  toast('Saliste del modo juego', `Hoy llevas ${J.puntos} ${J.puntos === 1 ? 'punto' : 'puntos'}`);
}
// Si el navegador no deja capturar el mouse, se juega «libre»: arrastrar para mirar y clic para pintar.
function modoLibre() {
  J.libre = true; J.bloqueado = true; pausa(false);
  hud.querySelector('.hud-ayuda').innerHTML = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> moverte · arrastra para mirar · clic para pintar · <kbd>Espacio</kbd> saltar · <kbd>Esc</kbd> pausa';
}
function bloquear() {
  pausa(false);
  if (J.libre) { J.bloqueado = true; return; }
  try {
    // Captura normal del mouse (el modo «en crudo» daba giros bruscos con mouses de mucha
    // sensibilidad: el dueño 04-12 lo vio como la vista que vibra y se va hacia arriba).
    const p = renderer.domElement.requestPointerLock();
    if (p && p.catch) p.catch(modoLibre);
    setTimeout(() => { if (J.on && !J.bloqueado && $('hPausa').hidden) modoLibre(); }, 700);
  } catch (e) { modoLibre(); }
}
document.addEventListener('pointerlockchange', () => {
  if (J.libre) return;
  J.bloqueado = document.pointerLockElement === renderer.domElement;
  if (J.bloqueado) J.desdeBloqueo = performance.now();
  if (!J.on) return;
  if (!J.bloqueado) { J.teclas.clear(); pausa(true, !J.iniciado); }
});
function estadoAhora() {
  const c = A.control(); if (!c) return undefined;
  const p = c.pj.position;
  return { x: +p.x.toFixed(2), y: +Math.max(0, p.y).toFixed(2), z: +p.z.toFixed(2), ry: +c.pj.rotation.y.toFixed(2), mov: false, juego: J.on, color, caido: J.caido };
}
G.estadoExtra.push(() => J.on ? { juego: true, color, caido: J.caido } : null);

// ---------- mirar y moverse ----------
document.addEventListener('mousemove', e => {
  if (!J.on || !J.bloqueado || J.caido) return;
  if (J.libre) { if (!(e.buttons & 1)) return; J.arrastre = (J.arrastre || 0) + Math.abs(e.movementX) + Math.abs(e.movementY); }
  // Recién capturado, el navegador a veces manda un salto falso enorme: solo ese se ignora.
  if (performance.now() - (J.desdeBloqueo || 0) < 150) return;
  // Chrome en Windows a veces manda un movimiento falso, mucho más grande que los de
  // alrededor (la vista pegaba un tirón hacia arriba o al lado): se descarta el que se sale
  // muchísimo del ritmo que trae la mano; los giros rápidos de verdad crecen de a poco y pasan.
  const mag = Math.hypot(e.movementX, e.movementY);
  J.ritmo = J.ritmo ?? 8;
  if (mag > 60 && mag > J.ritmo * 5) { J.ritmo = Math.min(J.ritmo * 1.6, 200); return; }
  J.ritmo += (Math.max(4, mag) - J.ritmo) * 0.25;
  const mxv = Math.max(-80, Math.min(80, e.movementX)), myv = Math.max(-80, Math.min(80, e.movementY));
  const k = J.libre ? 0.0045 : 0.0022;
  J.yaw -= mxv * k; J.pitch -= myv * k;
  J.pitch = Math.max(-1.45, Math.min(1.45, J.pitch));
});
const MIAS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' '];
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!J.on) {
    if (k === 'j' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && !e.ctrlKey && !e.metaKey) entrar();
    return;
  }
  if (k === 'j' && J.bloqueado) { salir(); return; }
  if (k === 'escape' && J.libre) { J.bloqueado = false; J.teclas.clear(); pausa(true); return; }
  if (MIAS.includes(k)) { J.teclas.add(k); e.preventDefault(); }
  if (k === ' ' && J.piso && !J.caido && J.bloqueado) { J.vy = SALTO; J.piso = false; }
});
addEventListener('keyup', e => J.teclas.delete(e.key.toLowerCase()));
addEventListener('blur', () => J.teclas.clear());

function mover(dt) {
  const c = A.control(), pj = c.pj;
  dt = Math.min(dt, 0.1); // si un cuadro se atrasa, se avanza lo que corresponde (sin frenazos)
  const t = J.teclas, ad = (t.has('w') || t.has('arrowup')) - (t.has('s') || t.has('arrowdown')), de = (t.has('d') || t.has('arrowright')) - (t.has('a') || t.has('arrowleft'));
  let mx = 0, mz = 0;
  if (!J.caido && (ad || de)) {
    const fx = -Math.sin(J.yaw), fz = -Math.cos(J.yaw);
    mx = fx * ad - fz * de; mz = fz * ad + fx * de;
    const l = Math.hypot(mx, mz); mx /= l; mz /= l;
    const paso = (t.has('shift') ? 5.4 : 3.3) * dt;
    const nx = pj.position.x + mx * paso, nz = pj.position.z + mz * paso;
    if (!choque(nx, pj.position.z)) pj.position.x = nx;
    if (!choque(pj.position.x, nz)) pj.position.z = nz;
  }
  c.moviendo = !!(ad || de) && !J.caido;
  // saltar y caer
  J.vy -= GRAV * dt; pj.position.y += J.vy * dt;
  if (pj.position.y <= 0) { pj.position.y = 0; J.vy = 0; J.piso = true; }
  pj.rotation.y = J.yaw + Math.PI; pj.rotation.x = J.caido ? -1.45 : 0;
  // Cámara en los ojos, FIJA a la altura de la vista: sin balanceo al caminar (el dueño 04-12:
  // «la pantalla va como si el personaje estuviera saltando a cada rato»). Al caer pintado
  // baja suave al suelo y vuelve suave al revivir, en vez de saltar de golpe.
  const k = 1 - Math.exp(-dt * 8);
  J.alto = J.alto ?? OJOS; J.alto += ((J.caido ? 0.35 : OJOS) - J.alto) * k;
  J.inclina = J.inclina ?? 0; J.inclina += ((J.caido ? 1 : 0) - J.inclina) * k;
  camera.position.set(pj.position.x, pj.position.y + J.alto, pj.position.z);
  camera.rotation.set(J.pitch + (0.9 - J.pitch) * J.inclina, J.yaw, 0.4 * J.inclina);
  // retroceso del arma (solo al disparar; caminando el arma queda quieta)
  J.retroceso = Math.max(0, J.retroceso - dt * 6);
  arma.position.z = -0.3 + J.retroceso * 0.04; arma.rotation.x = J.retroceso * 0.2;
  arma.visible = !J.caido;
  arma.position.y = -0.11;
}

// ---------- a quién se le puede pegar ----------
const ray = new THREE.Raycaster(); ray.far = 60;
const centroPantalla = new THREE.Vector2(0, 0);
function objetivos() { // raíz del mono -> qué es
  const m = new Map();
  for (const [id, pj] of Object.entries(personas3D)) if (pj.visible) m.set(pj, { tipo: 'npc', id, pj });
  for (const f of fantasmas) if (!f.controlado) m.set(f.pj, { tipo: 'npc', id: f.p.id, pj: f.pj });
  mensajeros.forEach((ms, i) => m.set(ms.pj, { tipo: 'npc', id: 'mensajero' + i, pj: ms.pj }));
  for (const r of remotos.values()) m.set(r.pj, r.juego ? { tipo: 'jugador', clave: r.clave, pj: r.pj, r } : { tipo: 'npc', id: r.persona_id || r.clave, pj: r.pj });
  // los que fueron a un evento (convivir.js) son monos sueltos en la escena
  for (const o of scene.children) if (o.userData && o.userData.partes && o.visible && !m.has(o)) m.set(o, { tipo: 'npc', id: 'mono' + o.id, pj: o });
  for (const k of [...m.keys()]) if (!k || !k.isObject3D) m.delete(k);
  return m;
}
function visibleTodo(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function apuntar(soloGente = false) {
  ray.setFromCamera(centroPantalla, camera);
  const c = A.control(), yo = c && c.pj;
  const mapa = objetivos();
  const hits = ray.intersectObjects(soloGente ? [...mapa.keys()] : scene.children, true);
  for (const h of hits) {
    const o = h.object;
    if (!(o.isMesh || o.isInstancedMesh) || o === pintura.malla) continue;
    if (arma.children.includes(o) || o.parent === arma) continue;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mt && mt.transparent && mt.opacity < 0.2) continue;
    if (!visibleTodo(o)) continue;
    let raiz = o; while (raiz.parent && raiz.parent !== scene && !mapa.has(raiz)) raiz = raiz.parent;
    if (raiz === yo) continue;
    return { hit: h, objetivo: mapa.get(raiz) || null };
  }
  return null;
}

// ---------- disparos, balas y manchas ----------
const balas = [];
const geoBala = new THREE.SphereGeometry(0.035, 10, 8);
function bala(o, d, col, distancia = 40, alLlegar) {
  const m = new THREE.Mesh(geoBala, new THREE.MeshBasicMaterial({ color: col }));
  m.position.copy(o); scene.add(m);
  balas.push({ m, d: d.clone().normalize(), resta: distancia, alLlegar });
}
const MAX_MANCHAS = 150;
const pintura = { malla: null, i: 0 };
{ // todas las manchas en una sola malla instanciada (barato)
  const geo = new THREE.CircleGeometry(0.16, 14);
  const p = geo.attributes.position; // borde irregular, como salpicadura
  for (let i = 1; i < p.count; i++) { const k = 0.7 + Math.random() * 0.6; p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
  pintura.malla = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), MAX_MANCHAS);
  pintura.malla.setColorAt(0, new THREE.Color('#ffffff')); // crea el color por instancia antes del primer dibujo
  pintura.malla.count = 0; pintura.malla.frustumCulled = false;
  pintura.malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(pintura.malla);
}
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _c = new THREE.Color();
function mancha(punto, normal, col) {
  _q.setFromUnitVectors(_z, normal);
  const k = 0.7 + Math.random() * 0.8; _s.set(k, k, k);
  const rot = new THREE.Quaternion().setFromAxisAngle(_z, Math.random() * 6.28); _q.multiply(rot);
  _m.compose(punto.clone().addScaledVector(normal, 0.012), _q, _s);
  const i = pintura.i % MAX_MANCHAS; pintura.i++;
  pintura.malla.setMatrixAt(i, _m); pintura.malla.setColorAt(i, _c.set(col));
  pintura.malla.count = Math.min(MAX_MANCHAS, pintura.i);
  pintura.malla.instanceMatrix.needsUpdate = true; if (pintura.malla.instanceColor) pintura.malla.instanceColor.needsUpdate = true;
}
function chispas(punto, col) { // estallido de gotitas
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Mesh(geoBala, new THREE.MeshBasicMaterial({ color: col })); g.scale.setScalar(0.5);
    g.position.copy(punto); scene.add(g);
    gotas.push({ g, v: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3), vida: 0.5 });
  }
}
const gotas = [];

// compañeros pintados (los que no juegan): manchados 5 s, inclinados, y vuelven
const pintados = new Map(); // pj -> { pj, mancha, hasta, rz }
function pintarNpc(obj, punto, col) {
  const pj = obj.pj; if (pintados.has(pj)) return false;
  const loc = pj.worldToLocal(punto.clone());
  const mn = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.2 }));
  mn.scale.set(1, 0.6, 0.35); mn.position.copy(loc); pj.add(mn);
  pintados.set(pj, { pj, mn, hasta: performance.now() + 5000, rz: pj.rotation.z });
  pj.rotation.z = pj.rotation.z + (Math.random() < 0.5 ? -0.35 : 0.35);
  A.emote?.(pj, '💥');
  return true;
}
function revivirNpc(n) { n.pj.remove(n.mn); n.pj.rotation.z = n.rz; pintados.delete(n.pj); A.emote?.(n.pj, '✨'); }

function disparar() {
  if (!J.on || !J.bloqueado || J.caido) return;
  const ahora = performance.now(); if (ahora - J.ultTiro < 180) return;
  J.ultTiro = ahora; J.retroceso = 1;
  sonido('tiro');
  const r = apuntar();
  const origen = new THREE.Vector3(); arma.localToWorld(origen.set(0, 0.02, -0.45));
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const destino = r ? r.hit.point.clone() : camera.position.clone().addScaledVector(dir, 40);
  const d = destino.clone().sub(origen), largo = d.length();
  if (real) A.enviar({ tiro: { o: [origen.x, origen.y, origen.z].map(v => +v.toFixed(2)), d: [d.x / largo, d.y / largo, d.z / largo].map(v => +v.toFixed(3)) } }).catch(() => {});
  const col = color;
  bala(origen, d, col, largo, () => {
    if (!r) return;
    const n = r.hit.face ? r.hit.face.normal.clone().transformDirection(r.hit.object.matrixWorld) : dir.clone().negate();
    chispas(r.hit.point, col);
    const ob = r.objetivo;
    if (!ob) { mancha(r.hit.point, n, col); sonido('plaf'); return; }
    if (ob.tipo === 'jugador') {
      if (!real) return;
      A.enviar({ golpe: ob.clave }).then(res => {
        const g = res && res.ok && res.data && res.data.golpe;
        if (g && g.ok) { sonido('punto'); centroTexto(`+${g.puntos}`, `¡Pintaste a ${esc(ob.r.nombre)}!`, 1300); }
      }).catch(() => {});
    } else if (pintarNpc(ob, r.hit.point, col)) {
      sonido('punto');
      if (real) A.enviar({ golpe: 'npc:' + ob.id }).then(res => { const g = res && res.ok && res.data && res.data.golpe; if (g && g.ok) centroTexto('+1', 'Compañero pintado', 900); }).catch(() => {});
      else { J.puntos++; $('hPuntos').textContent = J.puntos; centroTexto('+1', 'Compañero pintado', 900); }
    }
  });
}
renderer.domElement.addEventListener('mousedown', e => { if (J.on && J.bloqueado && e.button === 0) { if (J.libre) J.arrastre = 0; else disparar(); } });
renderer.domElement.addEventListener('mouseup', e => { if (J.on && J.libre && J.bloqueado && e.button === 0 && (J.arrastre || 0) < 6) disparar(); });

// ---------- sonidos (hechos en el navegador) ----------
let ctx = null;
function sonido(tipo) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(ctx.destination);
    if (tipo === 'tiro') { o.type = 'square'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.start(t); o.stop(t + 0.11); }
    else if (tipo === 'plaf') { o.type = 'sine'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.12); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.start(t); o.stop(t + 0.15); }
    else if (tipo === 'punto') { o.type = 'triangle'; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + 0.08); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.start(t); o.stop(t + 0.23); }
    else if (tipo === 'caer') { o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.5); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55); o.start(t); o.stop(t + 0.56); }
  } catch (e) { /* sin audio */ }
}

// ---------- me pintaron: caigo y revivo en otra oficina ----------
const SALAS_REVIVIR = Object.keys(PLANO).filter(id => !['bano', 'banom', 'basura', 'almacen', 'rld_banos', 'rld_bodega'].includes(id));
function revivir() {
  const c = A.control(); if (!c) return;
  for (let intento = 0; intento < 40; intento++) {
    const id = SALAS_REVIVIR[Math.floor(Math.random() * SALAS_REVIVIR.length)], p = PLANO[id];
    const x = p.x0 + 0.4 + Math.random() * (p.x1 - p.x0 - 0.8), z = p.z0 + 0.4 + Math.random() * (p.z1 - p.z0 - 0.8);
    if (!choque(x, z)) { c.pj.position.set(x, 0, z); break; }
  }
  J.caido = false; $('hRojo').classList.remove('on');
  centroTexto('✨ ¡Reviviste!', 'Invencible por un momento', 1500);
  if (real) A.enviar({ estado: estadoAhora() }).catch(() => {});
}
(G.canal.golpe = G.canal.golpe || []).push(ev => {
  if (!J.on || J.caido) return;
  J.caido = true; J.teclas.clear(); sonido('caer');
  $('hRojo').style.background = `radial-gradient(circle, transparent 35%, ${ev.color || '#dc2626'}cc)`;
  $('hRojo').classList.add('on');
  let n = 3; centroTexto(`🎨 Te pintó ${esc(ev.nombre || 'alguien')}`, `Revives en ${n}…`);
  const iv = setInterval(() => { n--; if (n > 0 && J.caido) centroTexto(`🎨 Te pintó ${esc(ev.nombre || 'alguien')}`, `Revives en ${n}…`); else { clearInterval(iv); if (J.on) revivir(); } }, 1000);
  if (real) A.enviar({ estado: estadoAhora() }).catch(() => {});
});
(G.canal.pintado = G.canal.pintado || []).push(ev => {
  if (!J.on) return;
  const yo = A.miClave;
  feed(`<b>${esc(ev.de === yo ? 'Tú' : ev.de_nombre)}</b> 🎨 <b>${esc(ev.a === yo ? 'a ti' : ev.a_nombre)}</b>`);
});
(G.canal.marcador = G.canal.marcador || []).push(ev => { J.marcador = ev.lista || []; if (J.on) pintarMarcador(); });
(G.canal.estado = G.canal.estado || []).push(ev => { if (ev.marcador) { J.marcador = ev.marcador; if (J.on) pintarMarcador(); } });
(G.canal.tiro = G.canal.tiro || []).push(ev => { // las balas de los demás se ven volar
  if (!Array.isArray(ev.o) || !Array.isArray(ev.d)) return;
  const o = new THREE.Vector3(...ev.o), d = new THREE.Vector3(...ev.d);
  ray.set(o, d.clone().normalize());
  const h = ray.intersectObjects(scene.children, true).find(x => x.object.isMesh && x.object !== pintura.malla && visibleTodo(x.object) && !(x.object.material && x.object.material.transparent && x.object.material.opacity < 0.2) && x.distance > 0.3);
  const col = ev.color || '#ff2d75';
  bala(o, d, col, h ? h.distance : 30, () => { if (h) { chispas(h.point, col); if (h.face) mancha(h.point, h.face.normal.clone().transformDirection(h.object.matrixWorld), col); } });
});
// quien está jugando se ve con su color en el nombre
G.remoto.push(r => {
  if (!r.et) return;
  r.et.element.classList.toggle('jugando', !!r.juego);
  r.et.element.style.boxShadow = r.juego ? `0 0 0 2px ${r.color || '#ff2d75'}` : '';
});

// ---------- cada cuadro ----------
G.cuadro.push((dt, t) => {
  for (let i = balas.length - 1; i >= 0; i--) {
    const b = balas[i], paso = Math.min(b.resta, 45 * dt);
    b.m.position.addScaledVector(b.d, paso); b.resta -= paso;
    if (b.resta <= 0.001) { scene.remove(b.m); b.m.material.dispose(); balas.splice(i, 1); if (b.alLlegar) b.alLlegar(); }
  }
  for (let i = gotas.length - 1; i >= 0; i--) {
    const g = gotas[i]; g.vida -= dt; g.v.y -= 9 * dt; g.g.position.addScaledVector(g.v, dt);
    if (g.vida <= 0) { scene.remove(g.g); g.g.material.dispose(); gotas.splice(i, 1); }
  }
  const ahora = performance.now();
  for (const n of [...pintados.values()]) if (ahora > n.hasta) revivirNpc(n);
  if (J.on && J.bloqueado && ahora - J.ultApuntar > 120) { // la mira se pone de color si apuntas a alguien
    J.ultApuntar = ahora;
    const r = apuntar(true);
    $('hMira').classList.toggle('pega', !!(r && r.objetivo));
  }
  if (J.on && ahora - (J.ultNombres || 0) > 250) { // en primera persona solo se ven los nombres de quienes están cerca
    J.ultNombres = ahora;
    const yo = camera.position, w = new THREE.Vector3();
    scene.traverse(o => {
      if (!o.isCSS2DObject || !o.element.classList.contains('nombre')) return;
      o.getWorldPosition(w);
      o.element.classList.toggle('fps-lejos', w.distanceTo(yo) > 7);
    });
  }
});

bJuego.onclick = () => (J.on ? salir() : entrar());
if (tactil) bJuego.title = 'El modo juego es para computador (mouse y teclado)';
Object.assign(A, { entrarJuego: entrar, salirJuego: salir, juego: J });
