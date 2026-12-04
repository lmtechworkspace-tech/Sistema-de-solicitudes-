// Oficina virtual — VOZ POR CERCANÍA (2026-12-04). Como en una oficina de verdad:
// escuchas a quien está cerca de tu mono, y más fuerte mientras más cerca.
// Audio directo entre navegadores (WebRTC); SIGSO solo pasa la «señal» para que
// se encuentren (presenciaOficina { senal }). El audio NO pasa por el servidor ni se graba.
const A = window.OFICINA_3D;
const { D, G, toast } = A;
const real = D.modo === 'real';
const bHablar = document.getElementById('bHablar');
const CERCA = 9, LEJOS = 12; // metros: se conecta bajo 9 y se corta sobre 12
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

const V = { on: false, mudo: false, mic: null, ctx: null, pares: new Map(), propio: false, analizadorMio: null };

// ---------- widget de estado ----------
const caja = document.createElement('div'); caja.className = 'voz-estado'; caja.hidden = true;
caja.innerHTML = `<span id="vTexto">🎙️ Voz activa</span><span class="voz-nivel" title="Tu micrófono"><i id="vNivel"></i></span>
  <button data-v-mudo>Silenciar</button><button data-v-salir>Colgar</button>`;
document.body.appendChild(caja);
caja.addEventListener('click', e => { if (e.target.closest('[data-v-mudo]')) silenciar(); else if (e.target.closest('[data-v-salir]')) apagar(); });
function pintarEstado() {
  const conectados = [...V.pares.values()].filter(p => p.conectado);
  caja.classList.toggle('mudo', V.mudo);
  caja.querySelector('[data-v-mudo]').textContent = V.mudo ? 'Activar mic' : 'Silenciar';
  caja.querySelector('#vTexto').textContent = V.mudo ? '🔇 Micrófono apagado' : conectados.length ? `🎙️ Hablando con ${conectados.map(p => p.nombre).slice(0, 3).join(', ')}${conectados.length > 3 ? '…' : ''}` : '🎙️ Acércate a alguien para hablar';
  bHablar.classList.toggle('on', V.on); bHablar.classList.toggle('mudo', V.on && V.mudo);
  bHablar.querySelector('span').textContent = V.on ? (V.mudo ? 'Mic apagado' : 'Hablando') : 'Hablar';
}

// ---------- encender y apagar ----------
async function encender() {
  if (!real) { toast('Ingresa a SIGSO para hablar', 'La voz es entre personas reales de la oficina'); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) { toast('Tu navegador no permite voz', 'Prueba con Chrome o Edge actualizados'); return; }
  try { V.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { toast('No hay permiso para el micrófono', 'Autorízalo en el candado de la barra de direcciones'); return; }
  V.ctx = new (window.AudioContext || window.webkitAudioContext)();
  const fuente = V.ctx.createMediaStreamSource(V.mic); V.analizadorMio = V.ctx.createAnalyser(); V.analizadorMio.fftSize = 256; fuente.connect(V.analizadorMio);
  V.on = true; V.mudo = false;
  V.propio = !A.control();
  if (V.propio) A.iniciarControl(); // para hablar con alguien hay que estar caminando en la oficina
  caja.hidden = false; pintarEstado();
  toast('🎙️ Voz activada', 'Acércate al mono de alguien que también tenga la voz encendida. Te escucha quien está cerca.', 6000);
}
function apagar() {
  if (!V.on) return;
  V.on = false;
  for (const clave of [...V.pares.keys()]) cerrar(clave);
  V.mic?.getTracks().forEach(t => t.stop()); V.mic = null;
  V.ctx?.close(); V.ctx = null;
  caja.hidden = true; pintarEstado();
}
function silenciar(m = !V.mudo) { V.mudo = m; V.mic?.getAudioTracks().forEach(t => { t.enabled = !m; }); pintarEstado(); }
G.estadoExtra.push(() => V.on ? { voz: true } : null);
bHablar.onclick = () => (V.on ? apagar() : encender());
addEventListener('keydown', e => { // M = silenciar / activar el micrófono
  if (!V.on || e.key.toLowerCase() !== 'm' || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') || e.ctrlKey || e.metaKey) return;
  silenciar();
});

// ---------- conexiones entre pares ----------
const enviarSenal = (a, d) => A.enviar({ senal: { a, d } }).catch(() => {});
function esperarIce(pc) { // se manda la descripción completa (sin goteo de candidatos): menos mensajes
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(ok => {
    const fin = () => { pc.removeEventListener('icegatheringstatechange', ver); ok(); };
    const ver = () => { if (pc.iceGatheringState === 'complete') fin(); };
    pc.addEventListener('icegatheringstatechange', ver); setTimeout(fin, 2500);
  });
}
function nuevoPar(clave, nombre) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const par = { pc, clave, nombre: nombre || 'Alguien', conectado: false, audio: null, ganancia: null, analizador: null, desde: performance.now() };
  V.mic.getTracks().forEach(t => pc.addTrack(t, V.mic));
  pc.ontrack = ev => {
    const flujo = ev.streams[0] || new MediaStream([ev.track]);
    // Chrome necesita el flujo pegado a un <audio> (mudo) para que WebAudio lo reciba
    par.audio = new Audio(); par.audio.srcObject = flujo; par.audio.muted = true; par.audio.play().catch(() => {});
    const src = V.ctx.createMediaStreamSource(flujo);
    par.ganancia = V.ctx.createGain(); par.ganancia.gain.value = 0;
    par.analizador = V.ctx.createAnalyser(); par.analizador.fftSize = 256;
    src.connect(par.analizador); src.connect(par.ganancia); par.ganancia.connect(V.ctx.destination);
    if (V.ctx.state === 'suspended') V.ctx.resume();
  };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected' && !par.conectado) { par.conectado = true; toast(`🎙️ Ahora hablas con ${par.nombre}`, 'Mientras más cerca, más fuerte se escuchan', 2500); pintarEstado(); }
    if (s === 'failed' || s === 'closed') { cerrar(clave); }
  };
  V.pares.set(clave, par);
  return par;
}
function cerrar(clave) {
  const p = V.pares.get(clave); if (!p) return;
  V.pares.delete(clave);
  try { p.pc.close(); } catch (e) { /* ya cerrada */ }
  if (p.audio) { p.audio.srcObject = null; }
  try { p.ganancia?.disconnect(); } catch (e) { /* nada */ }
  const r = A.remotos.get(clave); r?.et?.element.classList.remove('hablando-voz');
  if (p.conectado && V.on) toast(`Se cortó la voz con ${p.nombre}`, 'Te alejaste', 2000);
  pintarEstado();
}
async function llamar(clave, nombre) {
  const par = nuevoPar(clave, nombre);
  try {
    await par.pc.setLocalDescription(await par.pc.createOffer());
    await esperarIce(par.pc);
    enviarSenal(clave, { tipo: 'oferta', sdp: par.pc.localDescription.sdp });
  } catch (e) { cerrar(clave); }
}
(G.canal.senal = G.canal.senal || []).push(async ev => {
  if (!V.on || !ev || !ev.d) return;
  const { de, nombre, d } = ev;
  try {
    if (d.tipo === 'oferta') {
      if (V.pares.has(de)) cerrar(de); // empezamos de nuevo (el otro reintentó)
      const par = nuevoPar(de, nombre);
      await par.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      await par.pc.setLocalDescription(await par.pc.createAnswer());
      await esperarIce(par.pc);
      enviarSenal(de, { tipo: 'respuesta', sdp: par.pc.localDescription.sdp });
    } else if (d.tipo === 'respuesta') {
      const par = V.pares.get(de);
      if (par && par.pc.signalingState === 'have-local-offer') await par.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
    } else if (d.tipo === 'colgar') cerrar(de);
  } catch (e) { cerrar(de); }
});
G.remotoSale.push(r => cerrar(r.clave));

// ---------- cada medio segundo: con quién conectarse, y volumen por distancia ----------
const nivel = an => { const b = new Uint8Array(an.fftSize); an.getByteTimeDomainData(b); let s = 0; for (const v of b) s += (v - 128) * (v - 128); return Math.sqrt(s / b.length) / 128; };
// Va en un temporizador y no en el dibujo: con la oficina en segundo plano (otro módulo de
// SIGSO abierto) no se dibuja, pero la conversación debe seguir escuchándose.
// La posición del otro es la última que llegó (r.ult), que no depende de dibujar.
const posDe = r => (r.ult ? r.ult : r.pj.position);
let vuelta = 0;
setInterval(() => {
  if (!V.on) return;
  const c = A.control();
  if (!c) { if (V.pares.size) for (const k of [...V.pares.keys()]) { enviarSenal(k, { tipo: 'colgar' }); cerrar(k); } return; }
  const yo = c.pj.position;
  for (const p of V.pares.values()) { // volumen por distancia y quién está hablando
    const r = A.remotos.get(p.clave); if (!r || !p.ganancia) continue;
    const o = posDe(r), d = Math.hypot(o.x - yo.x, o.z - yo.z);
    const g = d <= 1.5 ? 1 : d >= LEJOS ? 0 : Math.pow(1 - (d - 1.5) / (LEJOS - 1.5), 1.6);
    p.ganancia.gain.setTargetAtTime(g, V.ctx.currentTime, 0.12);
    if (p.analizador) r.et?.element.classList.toggle('hablando-voz', nivel(p.analizador) > 0.04 && g > 0.02);
  }
  if (vuelta++ % 2) return; // conectar y cortar: cada medio segundo
  for (const r of A.remotos.values()) {
    const o = posDe(r), d = Math.hypot(o.x - yo.x, o.z - yo.z), par = V.pares.get(r.clave);
    if (r.voz && d < CERCA && !par && A.miClave && A.miClave < r.clave) llamar(r.clave, r.nombre); // llama siempre el de clave menor: sin choques
    if (par && (d > LEJOS || !r.voz)) { enviarSenal(r.clave, { tipo: 'colgar' }); cerrar(r.clave); }
    if (par && !par.conectado && performance.now() - par.desde > 15000) cerrar(r.clave); // no se logró: se reintenta solo
  }
  for (const k of [...V.pares.keys()]) if (!A.remotos.has(k)) cerrar(k);
}, 250);
G.cuadro.push(() => { // el medidor del micrófono propio sí va con el dibujo (solo se ve en pantalla)
  if (!V.on) return;
  if (V.analizadorMio) { const n = V.mudo ? 0 : Math.min(1, nivel(V.analizadorMio) * 6); caja.querySelector('#vNivel').style.width = (n * 100).toFixed(0) + '%'; }
});
// quien tiene la voz encendida se marca con 🎙️ en su nombre
G.remoto.push(r => { if (r.et) r.et.element.dataset.voz = r.voz ? '1' : ''; });
addEventListener('pagehide', apagar);
Object.assign(A, { vozEncender: encender, vozApagar: apagar, voz: V });
