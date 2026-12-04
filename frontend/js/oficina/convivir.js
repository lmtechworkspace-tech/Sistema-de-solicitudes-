// Oficina virtual — CONVIVIR (2026-12-04, pedido del dueño: «que sea un apartado
// donde se pueda convivir: informativo, pero entretenido»).
//  · Practicantes: entran con su cuenta de SIGSO aunque no tengan ficha en Calidad.
//  · Eventos: fiestas, pausas activas (con rutina guiada), desayunos y celebraciones.
//    Mientras duran, la sala se decora y quienes se sumaron aparecen ahí.
//  · Cumpleaños: día y mes (nunca el año), escritorio con globos y torta, tarjeta de saludos.
//  · Chat de la oficina y gestos (👋 👍 😂 ❤️ 🎉 👏 💃 🧘) sobre la cabeza del mono.
// Se engancha a la escena por window.OFICINA_3D (escena.js).
const A = window.OFICINA_3D;
const { THREE, K, D, scene, G, CSS2DObject, esc, toast, hablar, panel, personas3D, personaPorId, salaPorId, PLANO, centro, etiquetas } = A;
const real = D.modo === 'real';
const api = (accion, datos) => window.llamarApi(window.SIGSO_CONFIG.NODE_API_URL, accion, datos || {});
const yoId = () => (D.yo && D.yo.persona_id) || '';
const primer = n => String(n || '').trim().split(/\s+/)[0] || '';
const nombreDe = pid => { // quien no tiene puesto en la oficina igual tiene nombre
  const p = personaPorId[pid] || (D.sin_oficina || []).find(x => x.persona_id === pid);
  return p ? p.nombre : pid && pid === yoId() ? D.yo.nombre : 'Alguien';
};
const horaCorta = f => new Date(f).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function diaTexto(f) {
  const d = new Date(f), h = new Date(), m = new Date(); m.setDate(h.getDate() + 1);
  return d.toDateString() === h.toDateString() ? 'Hoy' : d.toDateString() === m.toDateString() ? 'Mañana' : d.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
}
const cabecera = (titulo, sub, color, extra = '') => `<div class="cab"><span class="chip" style="background:${color}"></span>
  <div><h2>${titulo}</h2><small>${sub}</small></div>${extra}<button class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>`;
function abrirPanel(html, boton) {
  A.detenerTour(true);
  panel.innerHTML = html; panel.classList.add('abierto');
  for (const b of ['bEventos', 'bCumples']) document.getElementById(b)?.classList.toggle('on', b === boton);
}
const btn = id => document.getElementById(id);
function insignia(id, n) { const s = btn(id)?.querySelector('.insignia'); if (!s) return; s.hidden = !n; s.textContent = n; }
const recargar = () => location.reload();
D.vivo = D.vivo || {};

// =====================================================================
// Animaciones extra: bailar y estirar (sobre la animación de siempre)
// =====================================================================
const animados = new Map(); // pj -> { tipo, hasta, fase, y0 }
function animar(pj, tipo, segundos = 4) {
  if (!pj || !pj.userData.partes) return;
  const t = A.reloj.elapsedTime, prev = animados.get(pj);
  animados.set(pj, { tipo, hasta: segundos === Infinity ? Infinity : t + segundos, fase: Math.random() * 6, y0: prev ? prev.y0 : pj.position.y,
    z0: prev ? prev.z0 : pj.userData.partes.brazos.map(b => b.rotation.z) });
}
function soltar(pj) {
  const a = animados.get(pj); if (!a) return;
  animados.delete(pj);
  const p = pj.userData.partes; p.brazos.forEach((b, i) => { b.rotation.z = a.z0[i]; }); p.cabeza.rotation.z = 0;
  if (!(A.control() && A.control().pj === pj && A.fps)) pj.position.y = a.y0;
}
function aplicarAnim(pj, a, t) {
  const p = pj.userData.partes, s = t + a.fase;
  if (a.tipo === 'baile') {
    const b = Math.sin(s * 8);
    p.brazos[0].rotation.x = -2.5 + b * 0.5; p.brazos[1].rotation.x = -2.5 - b * 0.5;
    p.brazos[0].rotation.z = -0.5 - b * 0.2; p.brazos[1].rotation.z = 0.5 - b * 0.2;
    p.cabeza.rotation.z = b * 0.18;
    if (!pj.userData.sentado) { pj.position.y = a.y0 + Math.abs(Math.sin(s * 8)) * 0.09; p.piernas[0].rotation.x = b * 0.35; p.piernas[1].rotation.x = -b * 0.35; }
  } else if (a.tipo === 'estirar') { // pausa activa: brazos arriba e inclinarse a los lados
    const l = Math.sin(s * 1.4);
    p.brazos[0].rotation.x = -3.0; p.brazos[1].rotation.x = -3.0;
    p.brazos[0].rotation.z = -0.15 + l * 0.35; p.brazos[1].rotation.z = 0.15 + l * 0.35;
    p.cabeza.rotation.z = l * 0.22;
  } else if (a.tipo === 'aplauso') {
    const c = Math.abs(Math.sin(s * 14));
    p.brazos[0].rotation.x = -1.4; p.brazos[1].rotation.x = -1.4;
    p.brazos[0].rotation.z = 0.25 + c * 0.35; p.brazos[1].rotation.z = -0.25 - c * 0.35;
  } else if (a.tipo === 'taza') { // desayuno: toma café de vez en cuando
    p.brazos[1].rotation.x = -1.2 - Math.max(0, Math.sin(s * 0.9)) * 1.1;
  }
}
function moverAnimados(t) {
  for (const [pj, a] of animados) {
    if (!pj.parent) { animados.delete(pj); continue; }
    if (t > a.hasta) { soltar(pj); continue; }
    aplicarAnim(pj, a, t);
  }
}

// =====================================================================
// Emojis que suben sobre la cabeza y globos de texto
// =====================================================================
function emote(pj, emoji, alto = 2.45) {
  if (!pj) return;
  const el = document.createElement('div'); el.className = 'emote'; el.textContent = emoji;
  const o = new CSS2DObject(el); o.position.set((Math.random() - 0.5) * 0.3, alto, 0); pj.add(o);
  setTimeout(() => { pj.remove(o); el.remove(); }, 2300);
}
const globosMios = new WeakMap();
function globoSobre(pj, texto, alto = 2.5, ms = 5500) { // globo de diálogo temporal sobre cualquier mono
  if (!pj) return;
  let g = globosMios.get(pj);
  if (!g) {
    const el = document.createElement('div'); el.className = 'globo hablando';
    g = new CSS2DObject(el); g.position.set(0, alto, 0); pj.add(g); globosMios.set(pj, g);
  }
  g.element.textContent = texto; g.element.classList.add('visible'); g.visible = true;
  clearTimeout(g._t); g._t = setTimeout(() => g.element.classList.remove('visible'), ms);
}

// =====================================================================
// Gestos
// =====================================================================
const GESTOS = [
  { k: 'hola', e: '👋', t: 'Saludar' }, { k: 'ok', e: '👍', t: 'Bien' }, { k: 'risa', e: '😂', t: 'Risa' }, { k: 'corazon', e: '❤️', t: 'Cariño' },
  { k: 'fiesta', e: '🎉', t: 'Fiesta' }, { k: 'aplauso', e: '👏', t: 'Aplaudir' }, { k: 'baile', e: '💃', t: 'Bailar' }, { k: 'estirar', e: '🧘', t: 'Estirarse' }
];
const GESTO = Object.fromEntries(GESTOS.map(g => [g.k, g]));
function animarGesto(pj, k) {
  if (k === 'hola') K.saludar(pj, A.reloj.elapsedTime, 2);
  else if (k === 'baile') animar(pj, 'baile', 5);
  else if (k === 'estirar') animar(pj, 'estirar', 5);
  else if (k === 'aplauso') animar(pj, 'aplauso', 2.2);
}
function hacerGesto(k) {
  const c = A.control(); if (!c || !GESTO[k]) return;
  emote(c.pj, GESTO[k].e); animarGesto(c.pj, k);
  if (real) A.enviar({ gesto: k }).catch(() => {});
}
const barraGestos = document.createElement('div'); barraGestos.className = 'gestos'; barraGestos.hidden = true;
barraGestos.innerHTML = GESTOS.map((g, i) => `<button data-gesto="${g.k}" title="${g.t} (${i + 1})">${g.e}<kbd>${i + 1}</kbd></button>`).join('');
document.body.appendChild(barraGestos);
barraGestos.addEventListener('click', e => { const b = e.target.closest('[data-gesto]'); if (b) hacerGesto(b.dataset.gesto); });
(G.canal.gesto = G.canal.gesto || []).push(ev => {
  const r = A.remotos.get(ev.clave), g = GESTO[ev.gesto]; if (!g) return;
  if (r) { emote(r.pj, g.e, r.base === 'fantasma' ? 3.1 : 2.45); animarGesto(r.pj, ev.gesto); }
});

// =====================================================================
// Chat de la oficina
// =====================================================================
const chat = { abierto: false, sinLeer: 0, msjs: new Map() };
const chatEl = document.createElement('div'); chatEl.className = 'chat'; chatEl.hidden = true;
chatEl.innerHTML = `<div class="chat-cab">💬 Chat de la oficina <small id="chatQuien"></small><button data-cerrar-chat aria-label="Cerrar">×</button></div>
  <div class="chat-lista" id="chatLista"></div>
  <form class="chat-pie" id="chatForm"><input id="chatTexto" maxlength="200" autocomplete="off" placeholder="${real ? 'Escribe a todos los que están en la oficina…' : 'Ingresa a SIGSO para chatear'}" ${real ? '' : 'disabled'}><button ${real ? '' : 'disabled'}>Enviar</button></form>`;
document.body.appendChild(chatEl);
const chatLista = chatEl.querySelector('#chatLista'), chatTexto = chatEl.querySelector('#chatTexto');
function pintarChat() {
  const lista = [...chat.msjs.values()].sort((a, b) => a.ts - b.ts).slice(-80);
  chatLista.innerHTML = lista.length ? lista.map(m => m.sistema ? `<div class="msj sistema">${esc(m.texto)}</div>`
    : `<div class="msj${m.mio ? ' mio' : ''}"><b>${esc(m.mio ? 'Tú' : m.nombre)} · ${horaCorta(m.ts)}</b>${esc(m.texto)}</div>`).join('')
    : '<div class="msj sistema">Nadie ha escrito todavía. ¡Saluda al equipo! 👋</div>';
  chatLista.scrollTop = chatLista.scrollHeight;
}
function abrirChat(abrir = !chat.abierto) {
  chat.abierto = abrir; chatEl.hidden = !abrir; document.body.classList.toggle('chat-abierto', abrir);
  btn('bChat')?.classList.toggle('on', abrir);
  if (abrir) { chat.sinLeer = 0; insignia('bChat', 0); pintarChat(); setTimeout(() => chatTexto.focus(), 30); }
}
function agregarMsj(m) {
  if (chat.msjs.has(m.id)) return false;
  m.mio = m.mio || (!!A.miClave && m.clave === A.miClave);
  chat.msjs.set(m.id, m);
  if (chat.msjs.size > 120) chat.msjs.delete(chat.msjs.keys().next().value);
  return true;
}
(G.canal.estado = G.canal.estado || []).push(ev => {
  let nuevos = 0;
  for (const m of ev.chat || []) if (agregarMsj(m)) nuevos++;
  if (nuevos && chat.abierto) pintarChat();
});
(G.canal.chat = G.canal.chat || []).push(m => {
  if (!agregarMsj(m)) return;
  const r = A.remotos.get(m.clave);
  if (r) globoSobre(r.pj, m.texto, r.base === 'fantasma' ? 3.2 : 2.55);
  if (chat.abierto) pintarChat();
  else { chat.sinLeer++; insignia('bChat', chat.sinLeer); toast(`💬 ${m.nombre}`, m.texto, 3500); }
});
chatEl.querySelector('#chatForm').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = chatTexto.value.trim(); if (!texto || !real) return;
  chatTexto.value = '';
  try {
    const r = await A.enviar({ chat: texto });
    if (!r || !r.ok) { toast('No se envió', (r && r.message) || ''); chatTexto.value = texto; return; }
    const m = r.data.chat; m.mio = true; agregarMsj(m); pintarChat();
    const c = A.control(); if (c && !A.fps) globoSobre(c.pj, texto);
  } catch (err) { toast('Sin conexión con SIGSO'); chatTexto.value = texto; }
});
chatTexto.addEventListener('keydown', e => { if (e.key === 'Escape') { abrirChat(false); chatTexto.blur(); } e.stopPropagation(); });
chatEl.querySelector('[data-cerrar-chat]').onclick = () => abrirChat(false);
btn('bChat').onclick = () => abrirChat();

// =====================================================================
// Eventos: fiestas, pausas activas, desayunos, celebraciones y cumpleaños
// =====================================================================
const TIPOS = {
  FIESTA: { ico: '🎉', txt: 'Fiesta', anim: 'baile' }, CUMPLEANOS: { ico: '🎂', txt: 'Cumpleaños', anim: 'baile' },
  PAUSA_ACTIVA: { ico: '🧘', txt: 'Pausa activa', anim: 'estirar' }, DESAYUNO: { ico: '☕', txt: 'Desayuno', anim: 'taza' },
  CELEBRACION: { ico: '🏆', txt: 'Celebración', anim: 'aplauso' }
};
const SALAS_EVENTO = ['comedor', 'reuniones', 'recepcion', 'podcast', 'operativo', 'jefaturas', 'prevencion', 'plataformas'];
const OPC_SALAS_EV = sel => SALAS_EVENTO.map(id => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(salaPorId[id].nombre)}</option>`).join('');
const eventos = () => D.vivo.eventos || [];
const enCurso = e => { const a = Date.now(); return new Date(e.inicio).getTime() <= a && new Date(e.fin).getTime() > a; };
const vigentes = () => eventos().filter(e => new Date(e.fin).getTime() > Date.now());
const soyAsistente = e => !!yoId() && e.asistentes.includes(yoId());
const puedoCancelar = e => D.puede_ordenar || (!!yoId() && e.organizador_id === yoId());

function tarjetaEvento(e) {
  const t = TIPOS[e.tipo] || TIPOS.FIESTA, s = salaPorId[e.sala_id] || {}, vivo = enCurso(e);
  const gente = e.asistentes.map(nombreDe).map(primer).filter(Boolean);
  const fest = e.festejado_id ? personaPorId[e.festejado_id] : null;
  return `<div class="ev${vivo ? ' encurso' : ''}">
    <div class="ev-cab"><span class="ev-ico">${t.ico}</span><div>
      <b>${esc(e.titulo)}</b>
      <small>${vivo ? `<span class="vivo">● Ahora</span> hasta las ${horaCorta(e.fin)}` : `${diaTexto(e.inicio)} ${horaCorta(e.inicio)}–${horaCorta(e.fin)}`} · ${esc(s.nombre || '')}</small>
      ${fest ? `<small>🎂 Para ${esc(fest.nombre)}</small>` : ''}
      ${e.descripcion ? `<small>${esc(e.descripcion)}</small>` : ''}
      <small>${gente.length ? `👥 ${esc(gente.slice(0, 8).join(', '))}${gente.length > 8 ? ` y ${gente.length - 8} más` : ''}` : 'Nadie se ha sumado todavía'} · organiza ${esc(primer(e.organizador_nombre))}</small>
    </div></div>
    <div class="ev-acc">
      ${real ? `<button class="${soyAsistente(e) ? '' : 'si'}" data-ev-unir="${e.evento_id}">${soyAsistente(e) ? 'Ya no voy' : vivo ? '¡Me uno!' : 'Voy'}</button>` : ''}
      <button data-ev-ir="${e.sala_id}">📍 Ir allá</button>
      ${vivo && e.tipo === 'PAUSA_ACTIVA' ? `<button class="si" data-pausa-guiada>🧘 Rutina guiada</button>` : ''}
      ${vivo && ['FIESTA', 'CUMPLEANOS', 'CELEBRACION'].includes(e.tipo) ? `<button data-musica>${musica.on ? '🔇 Parar música' : '🎵 Música'}</button>` : ''}
      ${real ? `<button data-muro="EVENTO|${e.evento_id}|${esc(e.titulo)}">💬 Muro</button>` : ''}
      ${real && puedoCancelar(e) ? `<button class="peligro" data-ev-cancelar="${e.evento_id}">Cancelar</button>` : ''}
    </div></div>`;
}
function formOrganizar({ tipo = 'FIESTA', sala = 'comedor', festejado = '' } = {}) {
  if (!real) return '<p class="pend-nota">Ingresa a SIGSO para organizar eventos.</p>';
  const ahora = new Date(Math.ceil(Date.now() / 900000) * 900000), fin = new Date(ahora.getTime() + 3600000);
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, hhmm = d => d.toTimeString().slice(0, 5);
  const personas = D.personas.filter(p => p.real && !p.invitado).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<div class="form-ev" id="formEv">
    <div class="tipos">${Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-ev-tipo="${k}" class="${k === tipo ? 'sel' : ''}">${t.ico} ${t.txt}</button>`).join('')}</div>
    <input id="evTitulo" maxlength="80" placeholder="Título (opcional), p. ej. «Once de fin de año»">
    <label class="fila">🎂 Para <select id="evFestejado"><option value="">¿A quién se celebra?</option>${personas.map(p => `<option value="${esc(p.id)}" ${p.id === festejado ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>
    <label class="fila">📍 Dónde <select id="evSala">${OPC_SALAS_EV(sala)}</select></label>
    <div class="fila"><input type="date" id="evFecha" value="${ymd(ahora)}"><input type="time" id="evDesde" value="${hhmm(ahora)}" step="900"><span>a</span><input type="time" id="evHasta" value="${hhmm(fin)}" step="900"></div>
    <textarea id="evDesc" rows="2" maxlength="300" placeholder="Detalles (opcional): qué llevar, la sorpresa…"></textarea>
    <button class="btn-rosa" data-ev-crear>Organizar</button>
  </div>`;
}
function abrirEventos(opciones = {}) {
  const vs = vigentes(), ahora = vs.filter(enCurso), prox = vs.filter(e => !enCurso(e));
  abrirPanel(cabecera('🎉 Eventos de la oficina', 'Fiestas, pausas activas, desayunos y celebraciones', '#db2777') + `<div class="cuerpo">
    ${real ? `<h3>Empezar ahora</h3><div class="rapidos">
      <button class="btn-rosa" data-rapido="PAUSA_ACTIVA|10|comedor">🧘 Pausa activa (10 min)</button>
      <button class="btn-suave" data-rapido="DESAYUNO|30|comedor">☕ Café juntos (30 min)</button>
      <button class="btn-suave" data-rapido="FIESTA|60|recepcion">🎉 Fiesta (1 h)</button></div>` : ''}
    <h3>Ahora ${ahora.length ? `(${ahora.length})` : ''}</h3>${ahora.length ? ahora.map(tarjetaEvento).join('') : '<p class="sin-desc">No hay nada en curso.</p>'}
    <h3>Próximos ${prox.length ? `(${prox.length})` : ''}</h3>${prox.length ? prox.map(tarjetaEvento).join('') : '<p class="sin-desc">Sin eventos próximos. ¡Organiza uno!</p>'}
    <h3>Organizar un evento</h3>${formOrganizar(opciones)}
    <p class="pend-nota">Al organizarlo, a todos los que tienen la oficina abierta les llega la invitación. Mientras dura, la sala se decora y quienes se sumaron aparecen ahí.</p>
  </div>`, 'bEventos');
  ajustarFormEv();
}
function ajustarFormEv() {
  const f = panel.querySelector('#formEv'); if (!f) return;
  const tipo = f.querySelector('[data-ev-tipo].sel')?.dataset.evTipo;
  f.querySelector('#evFestejado').parentElement.hidden = tipo !== 'CUMPLEANOS';
}
async function crearEvento(datos, boton) {
  if (boton) boton.disabled = true;
  try {
    const r = await api('crearEventoOficina', datos);
    if (!r || !r.ok) { toast('No se pudo organizar', (r && r.message) || ''); return null; }
    await A.refrescarVivo(); sincronizar(true);
    const t = TIPOS[r.data.tipo] || {};
    toast(`${t.ico || '🎉'} ¡Listo!`, `${r.data.titulo} · ${salaPorId[r.data.sala_id].nombre} · ${diaTexto(r.data.inicio)} ${horaCorta(r.data.inicio)}`);
    return r.data;
  } catch (e) { toast('Sin conexión con SIGSO'); return null; }
  finally { if (boton) boton.disabled = false; }
}
function irA(sala) {
  if (!A.control()) A.iniciarControl();
  if (A.control()) { A.rutaHacia(sala); toast(`Vamos a ${salaPorId[sala].nombre}`, 'Tu mono va caminando'); }
  else A.abrirSala(sala);
}
async function unirse(id, boton) {
  const e = eventos().find(x => x.evento_id === id); if (!e) return;
  const voy = !soyAsistente(e);
  if (boton) boton.disabled = true;
  const r = await api('unirseEventoOficina', { evento_id: id, unirse: voy }).catch(() => null);
  if (!r || !r.ok) { toast('No se pudo', (r && r.message) || 'Sin conexión'); if (boton) boton.disabled = false; return; }
  Object.assign(e, r.data); sincronizar(true);
  toast(voy ? '¡Te sumaste!' : 'Ya no vas', e.titulo);
  if (voy && enCurso(e)) irA(e.sala_id);
  refrescarPanel();
}
function refrescarPanel() { // vuelve a pintar el panel de convivir que esté abierto
  if (!panel.classList.contains('abierto')) return;
  if (btn('bEventos').classList.contains('on')) abrirEventos();
  else if (btn('bCumples').classList.contains('on')) abrirCumpleanos();
}

// --- muro / tarjeta de saludos ---
async function abrirMuro(tipo, id, titulo) {
  abrirPanel(cabecera(tipo === 'CUMPLEANOS' ? '🎂 Tarjeta de cumpleaños' : '💬 Muro del evento', esc(titulo), '#db2777') +
    `<div class="cuerpo"><div class="tarjeta"><h4>${tipo === 'CUMPLEANOS' ? `¡Feliz cumpleaños, ${esc(primer(titulo))}! 🎉` : esc(titulo)}</h4>
      <ul class="saludos" id="saludos"><li>Cargando…</li></ul>
      ${real ? `<textarea id="saludoTexto" rows="3" maxlength="240" placeholder="${tipo === 'CUMPLEANOS' ? 'Escribe tu saludo…' : 'Escribe en el muro…'}"></textarea>
      <div class="ev-acc"><button class="si" data-saludo-enviar="${tipo}|${esc(id)}|${esc(titulo)}">Publicar</button>
        ${['🎂', '🎉', '🥳', '❤️', '🎁', '🙌'].map(x => `<button data-emoji="${x}">${x}</button>`).join('')}</div>` : ''}</div>
      <button class="volver" data-volver-convivir="${tipo === 'CUMPLEANOS' ? 'cumples' : 'eventos'}">← Volver</button></div>`, tipo === 'CUMPLEANOS' ? 'bCumples' : 'bEventos');
  const r = await api('getSaludosOficina', { para_tipo: tipo, para_id: id }).catch(() => null);
  const ul = panel.querySelector('#saludos'); if (!ul) return;
  const lista = (r && r.ok && r.data.saludos) || [];
  ul.innerHTML = lista.length ? lista.map(s => `<li>${s.puede_borrar ? `<button data-saludo-borrar="${esc(s.mensaje_id)}|${tipo}|${esc(id)}|${esc(titulo)}" title="Borrar">✕</button>` : ''}${esc(s.texto)}<small>— ${esc(s.autor_nombre || 'Alguien')} · ${new Date(s.fecha).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}</small></li>`).join('')
    : `<li>${tipo === 'CUMPLEANOS' ? 'Sé la primera persona en saludar 🎈' : 'Aún no hay mensajes.'}</li>`;
}

// =====================================================================
// Pausa activa guiada (voz + temporizador + todos se estiran)
// =====================================================================
const RUTINA = [
  { ico: '🌬️', nombre: 'Respira profundo', txt: 'Inhala por la nariz contando hasta cuatro y bota el aire lento por la boca.', seg: 30 },
  { ico: '🙆', nombre: 'Cuello', txt: 'Lleva la oreja al hombro, suave, y cambia de lado. Sin forzar.', seg: 40 },
  { ico: '🤷', nombre: 'Hombros', txt: 'Sube los hombros hacia las orejas y suéltalos. Luego haz círculos hacia atrás.', seg: 40 },
  { ico: '🙌', nombre: 'Brazos arriba', txt: 'Entrelaza los dedos y estira los brazos hacia el techo. Crece hacia arriba.', seg: 40 },
  { ico: '🧘', nombre: 'Inclinación lateral', txt: 'Con los brazos arriba, inclínate a un lado y al otro, despacio.', seg: 40 },
  { ico: '✋', nombre: 'Muñecas y dedos', txt: 'Estira un brazo al frente y con la otra mano lleva los dedos hacia atrás. Cambia.', seg: 40 },
  { ico: '👀', nombre: 'Descanso visual', txt: 'Mira un punto lejano por la ventana. Parpadea varias veces.', seg: 30 }
];
let rutina = null;
function pintarRutina() {
  const c = panel.querySelector('#pausaGuia'); if (!c || !rutina) return;
  const paso = RUTINA[rutina.i], resta = Math.max(0, Math.ceil((rutina.hasta - Date.now()) / 1000));
  c.innerHTML = `<div class="grande">${paso.ico}</div><b>${rutina.i + 1}/${RUTINA.length} · ${esc(paso.nombre)}</b><p>${esc(paso.txt)}</p>
    <div class="barra-p"><i style="width:${100 - (resta / paso.seg) * 100}%"></i></div><div>⏱️ ${resta} s</div>
    <div class="ev-acc" style="justify-content:center"><button data-rutina-sig>Siguiente ›</button><button class="peligro" data-rutina-fin>Terminar</button></div>`;
}
function pasoRutina(i) {
  if (i >= RUTINA.length) { terminarRutina(true); return; }
  rutina.i = i; rutina.hasta = Date.now() + RUTINA[i].seg * 1000;
  hablar(`${RUTINA[i].nombre}. ${RUTINA[i].txt}`, { forzar: true });
  pintarRutina();
}
function iniciarRutina() {
  terminarRutina();
  abrirPanel(cabecera('🧘 Pausa activa', 'Unos minutos para el cuerpo: síguela desde tu puesto', '#16a34a') + `<div class="cuerpo"><div class="pausa-guia" id="pausaGuia"></div>
    <p class="pend-nota">Todos en la oficina se estiran contigo. Si tienes alguna lesión, hazlo suave o sáltate el ejercicio.</p></div>`, 'bEventos');
  rutina = { i: 0, hasta: 0, reloj: setInterval(() => { if (!rutina) return; if (Date.now() >= rutina.hasta) pasoRutina(rutina.i + 1); else pintarRutina(); }, 1000) };
  for (const pj of Object.values(personas3D)) if (!pj.userData.fantasma) animar(pj, 'estirar', Infinity);
  const c = A.control(); if (c) animar(c.pj, 'estirar', Infinity);
  pasoRutina(0);
}
function terminarRutina(fin = false) {
  if (!rutina) return;
  clearInterval(rutina.reloj); rutina = null;
  for (const [pj, a] of animados) if (a.tipo === 'estirar' && a.hasta === Infinity) soltar(pj);
  sincronizar(true);
  if (fin) {
    hablar('¡Muy bien! Terminaste la pausa activa. A seguir con energía.', { forzar: true });
    const cg = panel.querySelector('#pausaGuia');
    if (cg) cg.innerHTML = '<div class="grande">💪</div><b>¡Terminaste la pausa activa!</b><p>Toma agua y vuelve con energía.</p>';
    for (const pj of Object.values(personas3D)) if (!pj.userData.fantasma) emote(pj, '💪');
  }
}

// =====================================================================
// Música de fiesta (hecha en el navegador, sin archivos)
// =====================================================================
const musica = { on: false, ctx: null, t: null };
function tocarMusica(on = !musica.on) {
  musica.on = on;
  if (!on) { clearInterval(musica.t); musica.t = null; if (musica.ctx) { musica.ctx.close(); musica.ctx = null; } refrescarPanel(); return; }
  const ctx = musica.ctx = new (window.AudioContext || window.webkitAudioContext)();
  const salida = ctx.createGain(); salida.gain.value = 0.05; salida.connect(ctx.destination);
  const acordes = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  let paso = 0;
  const nota = (m, ini, dur, tipo = 'triangle', vol = 1) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = tipo; o.frequency.value = hz(m);
    g.gain.setValueAtTime(0.0001, ini); g.gain.exponentialRampToValueAtTime(vol, ini + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
    o.connect(g); g.connect(salida); o.start(ini); o.stop(ini + dur + 0.05);
  };
  const tick = () => {
    if (!musica.ctx) return;
    const t0 = ctx.currentTime + 0.05, ac = acordes[Math.floor(paso / 8) % 4];
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * 0.16;
      nota(ac[i % 3] + 12 * (i % 4 === 3 ? 1 : 0), t, 0.14, 'square', 0.35);
      if (i % 2 === 0) nota(ac[0] - 12, t, 0.15, 'triangle', 0.9);
      if (i % 4 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(1.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.connect(g); g.connect(salida); o.start(t); o.stop(t + 0.16); }
    }
    paso += 8;
  };
  tick(); musica.t = setInterval(tick, 1280);
  refrescarPanel();
}

// =====================================================================
// Decoración 3D de las salas con un evento en curso, y quienes asisten
// =====================================================================
const COLORES = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
const mat = (c, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.45 }, extra));
function globo(color) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), mat(color, { roughness: 0.25, metalness: 0.05 })); b.scale.y = 1.18; b.position.y = 0.55; g.add(b);
  g.add(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 8), mat(color)).translateY(0.34));
  const hilo = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.33, 0), new THREE.Vector3(0.02, 0, 0)]), new THREE.LineBasicMaterial({ color: '#94a3b8' }));
  g.add(hilo);
  return g;
}
function torta(velas = 3) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 28), mat('#f9a8d4')).translateY(0.05));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.018, 28), mat('#ffffff')).translateY(0.1));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 24), mat('#fde68a')).translateY(0.15));
  const llamas = [];
  for (let i = 0; i < velas; i++) {
    const a = (i / velas) * Math.PI * 2, x = Math.cos(a) * 0.07, z = Math.sin(a) * 0.07;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), mat(COLORES[i % COLORES.length])).translateX(x).translateY(0.225).translateZ(z));
    const ll = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: '#fbbf24' })); ll.position.set(x, 0.27, z); ll.scale.y = 1.6; g.add(ll); llamas.push(ll);
  }
  g.userData.llamas = llamas;
  return g;
}
function banderines(p) { // guirnalda de banderitas por las cuatro paredes
  const pos = [], col = [], c = new THREE.Color(), m = 0.18, y = 2.12;
  const lados = [[p.x0 + m, p.z0 + m, p.x1 - m, p.z0 + m], [p.x1 - m, p.z0 + m, p.x1 - m, p.z1 - m], [p.x1 - m, p.z1 - m, p.x0 + m, p.z1 - m], [p.x0 + m, p.z1 - m, p.x0 + m, p.z0 + m]];
  let k = 0;
  for (const [ax, az, bx, bz] of lados) {
    const largo = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.floor(largo / 0.32)), ux = (bx - ax) / n, uz = (bz - az) / n;
    for (let i = 0; i < n; i++) {
      const x = ax + ux * i, z = az + uz * i, comba = Math.sin((i / n) * Math.PI) * 0.18;
      pos.push(x, y - comba, z, x + ux, y - comba, z + uz, x + ux / 2, y - comba - 0.22, z + uz / 2);
      c.set(COLORES[k++ % COLORES.length]); for (let j = 0; j < 3; j++) col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}
function confeti(p, n = 260) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    pos[i * 3] = p.x0 + 0.2 + Math.random() * (p.x1 - p.x0 - 0.4); pos[i * 3 + 1] = Math.random() * 2.2; pos[i * 3 + 2] = p.z0 + 0.2 + Math.random() * (p.z1 - p.z0 - 0.4);
    c.set(COLORES[i % COLORES.length]); col.set([c.r, c.g, c.b], i * 3); vel[i] = 0.25 + Math.random() * 0.45;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.035, vertexColors: true }));
  pts.userData = { vel, p };
  return pts;
}
function bolaDisco() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 1, roughness: 0.15, flatShading: true, emissive: '#555' }));
  g.add(b); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 4), mat('#9ca3af')).translateY(0.35));
  for (let i = 0; i < 4; i++) { // haces de luz de colores (conos translúcidos)
    const cono = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.0, 18, 1, true), new THREE.MeshBasicMaterial({ color: COLORES[i * 2 % COLORES.length], transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    cono.position.y = -1.0; const piv = new THREE.Group(); piv.add(cono); piv.rotation.z = 0.55; piv.rotation.y = (i / 4) * Math.PI * 2; g.add(piv);
  }
  return g;
}
const decorados = new Map();   // evento_id -> { grupo, globos, confeti, llamas, bola }
const invitados = new Map();   // persona_id -> { pj, sentado, evento, tipo, ocultoPorMi }
const cumpleDeco = new Map();  // persona_id -> grupo
function decorar(e) {
  const p = PLANO[e.sala_id]; if (!p) return null;
  const g = new THREE.Group(), c = centro(e.sala_id), d = { grupo: g, globos: [], confeti: null, llamas: [], bola: null };
  const festivo = ['FIESTA', 'CUMPLEANOS', 'CELEBRACION'].includes(e.tipo);
  if (festivo) {
    g.add(banderines(p));
    for (let i = 0; i < 9; i++) {
      const gl = globo(COLORES[i % COLORES.length]);
      const esq = i % 4, x = esq % 2 ? p.x1 - 0.35 - Math.random() * 0.4 : p.x0 + 0.35 + Math.random() * 0.4, z = esq < 2 ? p.z0 + 0.35 + Math.random() * 0.4 : p.z1 - 0.35 - Math.random() * 0.4;
      gl.position.set(x, 1.3 + Math.random() * 0.4, z); gl.userData.fase = Math.random() * 6; gl.userData.y0 = gl.position.y; g.add(gl); d.globos.push(gl);
    }
    d.confeti = confeti(p); g.add(d.confeti);
  }
  if (e.tipo === 'FIESTA' || e.tipo === 'CELEBRACION') { d.bola = bolaDisco(); d.bola.position.set(c.x, 2.0, c.z); g.add(d.bola); }
  if (e.tipo === 'CUMPLEANOS' || e.tipo === 'DESAYUNO' || e.tipo === 'CELEBRACION') { // mesa con torta o con el desayuno
    const mesa = new THREE.Group(); mesa.position.set(c.x, 0, c.z);
    mesa.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 28), mat('#ffffff')).translateY(0.74));
    mesa.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.72, 12), mat('#374151')).translateY(0.36));
    if (e.tipo === 'DESAYUNO') {
      for (let i = 0; i < 5; i++) { const t = K.taza(COLORES[i]); const a = i / 5 * Math.PI * 2; t.position.set(Math.cos(a) * 0.28, 0.76, Math.sin(a) * 0.28); mesa.add(t); }
      const pan = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), mat('#d97706')); pan.scale.set(1.3, 0.6, 0.9); pan.position.set(0, 0.79, 0); mesa.add(pan);
    } else { const t = torta(e.tipo === 'CUMPLEANOS' ? 5 : 3); t.position.y = 0.76; mesa.add(t); d.llamas = t.userData.llamas; }
    g.add(mesa);
  }
  if (e.tipo === 'PAUSA_ACTIVA') { // colchonetas en el piso
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.025, 1.2), mat(['#22c55e', '#3b82f6', '#a855f7', '#f59e0b'][i], { roughness: 0.9 }));
      m.position.set(c.x - 0.7 + (i % 2) * 1.4, 0.015, c.z - 0.7 + Math.floor(i / 2) * 1.4); g.add(m);
    }
  }
  // un cartel sobre la sala
  const el = document.createElement('div'); el.className = 'cartel'; el.style.borderStyle = 'solid'; el.style.borderColor = '#f9a8d4';
  el.textContent = `${(TIPOS[e.tipo] || {}).ico || '🎉'} ${e.titulo} · hasta las ${horaCorta(e.fin)}`;
  el.addEventListener('click', ev => { ev.stopPropagation(); abrirEventos(); });
  const cartel = new CSS2DObject(el); cartel.position.set(c.x, 2.75, c.z); g.add(cartel);
  scene.add(g);
  return d;
}
function quitarDecorado(id) { const d = decorados.get(id); if (!d) return; d.grupo.traverse(o => { if (o.isCSS2DObject) o.element.remove(); }); scene.remove(d.grupo); decorados.delete(id); }
const ocultarRotulos = (obj, oculto) => obj.traverse(c => { if (c.isCSS2DObject && !c.userData.remoto) c.visible = !oculto; });
function excluidos() { // personas cuyo mono ya lo maneja otra parte (yo moviéndome, alguien en vivo)
  const s = new Set(); if (A.control()) s.add(yoId());
  for (const r of A.remotos.values()) if (r.persona_id) s.add(r.persona_id);
  return s;
}
function crearInvitado(pid, e, i, n) {
  const sentado = personas3D[pid], p = personaPorId[pid];
  if (!sentado || !p || p.fantasma || sentado.userData.fantasma || sentado.userData.levantado) return null;
  sentado.visible = false; ocultarRotulos(sentado, true); sentado.userData.levantado = true;
  const pj = K.personaje({ semilla: K.hash(p.id + p.nombre), camisa: (salaPorId[p.sala] || {}).color || '#64748b', sentado: false, genero: p.genero, audifonos: p.audifonos });
  const c = centro(e.sala_id), pl = PLANO[e.sala_id], r = Math.min(1.25, Math.min(pl.x1 - pl.x0, pl.z1 - pl.z0) / 2 - 0.45), a = (i / Math.max(1, n)) * Math.PI * 2 + 0.4;
  pj.position.set(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r); pj.rotation.y = Math.atan2(c.x - pj.position.x, c.z - pj.position.z);
  pj.traverse(o => { if (o.isMesh) o.userData.persona = pid; });
  const el = document.createElement('div'); el.className = 'nombre'; el.innerHTML = `<i style="background:#db2777"></i>`; el.append(`${(TIPOS[e.tipo] || {}).ico || ''} ${p.corto || primer(p.nombre)}`);
  el.addEventListener('click', ev => { ev.stopPropagation(); A.abrirPersona(pid); });
  const et = new CSS2DObject(el); et.position.set(0, 2.0, 0); pj.add(et);
  scene.add(pj);
  const anim = (TIPOS[e.tipo] || {}).anim; if (anim) animar(pj, anim, Infinity);
  return { pj, sentado, evento: e.evento_id };
}
function quitarInvitado(pid, devolver) {
  const inv = invitados.get(pid); if (!inv) return;
  animados.delete(inv.pj);
  inv.pj.traverse(o => { if (o.isCSS2DObject) o.element.remove(); });
  scene.remove(inv.pj); invitados.delete(pid);
  if (devolver) { inv.sentado.userData.levantado = false; inv.sentado.visible = true; ocultarRotulos(inv.sentado, false); A.aplicarEstados(); }
}
function decorarCumple(pid) { // globos y una torta en el escritorio de quien está de cumpleaños
  const pj = personas3D[pid]; if (!pj || cumpleDeco.has(pid)) return;
  const w = new THREE.Vector3(); pj.getWorldPosition(w);
  const g = new THREE.Group(); g.position.set(w.x, 0, w.z);
  for (let i = 0; i < 3; i++) { const gl = globo(COLORES[(i * 2 + 1) % COLORES.length]); gl.position.set(-0.45 + i * 0.12, 1.25 + i * 0.12, -0.3 + i * 0.05); gl.userData.fase = i * 2; gl.userData.y0 = gl.position.y; g.add(gl); }
  const t = torta(1); t.scale.setScalar(0.6); t.position.set(0.35, 0.77, 0.35); g.add(t);
  g.userData.llamas = t.userData.llamas;
  scene.add(g); cumpleDeco.set(pid, g);
  etiquetas[pid]?.classList.add('cumple');
  if (etiquetas[pid] && !etiquetas[pid].textContent.includes('🎂')) etiquetas[pid].append(' 🎂');
}

let firmaVivo = '';
function sincronizar(forzar = false) {
  const vs = vigentes(), activos = vs.filter(enCurso);
  const firma = JSON.stringify([activos.map(e => [e.evento_id, e.asistentes]), (D.vivo.cumpleanos || {}).hoy, [...excluidos()], !!rutina]);
  if (!forzar && firma === firmaVivo) return;
  firmaVivo = firma;
  // decorados
  const ids = new Set(activos.map(e => e.evento_id));
  for (const id of [...decorados.keys()]) if (!ids.has(id)) quitarDecorado(id);
  for (const e of activos) if (!decorados.has(e.evento_id)) { const d = decorar(e); if (d) decorados.set(e.evento_id, d); }
  // quienes asisten aparecen en la sala del evento
  const fuera = excluidos(), quiero = new Map();
  for (const e of activos) for (const pid of e.asistentes) if (!quiero.has(pid) && !fuera.has(pid) && personas3D[pid]) quiero.set(pid, e);
  for (const [pid, inv] of [...invitados]) if (!quiero.has(pid) || quiero.get(pid).evento_id !== inv.evento) quitarInvitado(pid, !fuera.has(pid));
  for (const e of activos) {
    const suyos = e.asistentes.filter(pid => quiero.get(pid) === e);
    suyos.forEach((pid, i) => { if (!invitados.has(pid)) { const inv = crearInvitado(pid, e, i, suyos.length); if (inv) invitados.set(pid, inv); } });
  }
  // cumpleaños de hoy
  for (const pid of (D.vivo.cumpleanos || {}).hoy || []) decorarCumple(pid);
  insignia('bEventos', activos.length);
  insignia('bCumples', ((D.vivo.cumpleanos || {}).hoy || []).length);
}

// ---------- el panel de una sala muestra sus eventos ----------
G.sala.push(id => {
  if (!SALAS_EVENTO.includes(id)) return '';
  const aqui = vigentes().filter(e => e.sala_id === id);
  return `${aqui.length ? `<h3>🎉 Eventos aquí</h3>${aqui.map(tarjetaEvento).join('')}` : ''}${real ? `<button class="enlace-pizarra" data-organizar-en="${id}">🎉 Organizar algo aquí</button>` : ''}`;
});

// =====================================================================
// Cumpleaños
// =====================================================================
const cumples = () => D.vivo.cumpleanos || { hoy: [], proximos: [], saludos: {} };
G.persona.push(p => {
  const c = cumples();
  if (c.hoy.includes(p.id)) return `<div class="tarjeta"><h4>🎂 ¡Hoy está de cumpleaños!</h4><div class="ev-acc"><button class="si" data-muro="CUMPLEANOS|${esc(p.id)}|${esc(p.nombre)}">✍️ Escribir en su tarjeta (${(c.saludos || {})[p.id] || 0})</button>${real ? `<button data-celebrar="${esc(p.id)}">🎉 Organizar celebración</button>` : ''}</div></div>`;
  const prox = (c.proximos || []).find(x => x.persona_id === p.id);
  return prox ? `<div class="estado-persona">🎂 Cumple el ${prox.dia} de ${MESES[prox.mes - 1]} · en ${prox.en_dias} ${prox.en_dias === 1 ? 'día' : 'días'}</div>` : '';
});
function abrirCumpleanos() {
  const c = cumples(), mio = c.mio, pid = yoId();
  const opDias = sel => Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === sel ? 'selected' : ''}>${i + 1}</option>`).join('');
  const opMeses = sel => MESES.map((m, i) => `<option value="${i + 1}" ${i + 1 === sel ? 'selected' : ''}>${m}</option>`).join('');
  const personas = D.personas.filter(p => p.real && !p.invitado).sort((a, b) => a.nombre.localeCompare(b.nombre));
  abrirPanel(cabecera('🎂 Cumpleaños', 'Solo el día y el mes: la edad no se publica', '#f59e0b') + `<div class="cuerpo">
    <h3>Hoy</h3>${c.hoy.length ? c.hoy.map(id => { const p = personaPorId[id]; if (!p) return ''; return `<div class="ev encurso"><div class="ev-cab"><span class="ev-ico">🎂</span><div><b>${esc(p.nombre)}</b><small>${esc(p.cargo)} · ${(c.saludos || {})[id] || 0} saludos en su tarjeta</small></div></div>
      <div class="ev-acc"><button class="si" data-muro="CUMPLEANOS|${esc(id)}|${esc(p.nombre)}">✍️ Escribir en su tarjeta</button><button data-ver-persona="${esc(id)}">Ver su puesto</button>${real ? `<button data-celebrar="${esc(id)}">🎉 Organizar celebración</button>` : ''}</div></div>`; }).join('')
      : '<p class="sin-desc">Hoy nadie está de cumpleaños.</p>'}
    <h3>Próximos 45 días</h3>${(c.proximos || []).length ? `<ul class="proximos">${c.proximos.map(x => `<li><span>🎈 <b>${esc(nombreDe(x.persona_id))}</b></span><span>${x.dia} de ${MESES[x.mes - 1]} · ${x.en_dias === 1 ? 'mañana' : `en ${x.en_dias} días`}</span></li>`).join('')}</ul>` : '<p class="sin-desc">Nadie en los próximos 45 días (o aún no lo han puesto).</p>'}
    ${real && pid ? `<h3>Mi cumpleaños</h3><div class="cumple-form" data-cumple="${esc(pid)}">Día <select data-c-dia>${opDias(mio && mio.dia)}</select> de <select data-c-mes>${opMeses(mio && mio.mes)}</select>
      <button class="btn-rosa" data-c-guardar>${mio ? 'Cambiar' : 'Guardar'}</button>${mio ? '<button class="btn-suave" data-c-quitar>Quitar</button>' : ''}</div>
      <p class="pend-nota">Así el equipo te saluda ese día. Solo se guarda el día y el mes.</p>` : real ? '<p class="pend-nota">Para poner tu cumpleaños necesitas tu ficha en Calidad o tu puesto en la oficina.</p>' : ''}
    ${D.puede_ordenar ? `<h3>Poner el de otra persona</h3><div class="cumple-form" data-cumple="">
      <select data-c-persona><option value="">Persona…</option>${personas.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select>
      <select data-c-dia>${opDias(1)}</select><select data-c-mes>${opMeses(1)}</select><button class="btn-rosa" data-c-guardar>Guardar</button></div>` : ''}
  </div>`, 'bCumples');
}

// =====================================================================
// Practicantes (quien ordena la oficina)
// =====================================================================
function abrirPracticantes() {
  const actuales = D.personas.filter(p => p.practicante && !p.fantasma);
  const cuentas = (D.candidatos_fantasma || []).filter(c => c.persona_id.startsWith('cuenta:'));
  const opc = A.OPCIONES_SALA;
  abrirPanel(cabecera('🎓 Practicantes', 'Entran con su cuenta de SIGSO, aunque no tengan ficha en Calidad', '#10b981') + `<div class="cuerpo">
    <p>Cuando a una practicante le crean su cuenta con el cargo «Practicante», se sienta sola (en Administración de Plataformas, o en Prevención si su cargo lo dice). Aquí la puedes cambiar de oficina, o sentar a cualquier otra cuenta que aún no tenga ficha.</p>
    <h3>Sentar a una cuenta de SIGSO</h3>
    ${cuentas.length ? `<div class="form-ev"><select id="prCuenta"><option value="">Elegir cuenta…</option>${cuentas.map(c => `<option value="${esc(c.persona_id)}">${esc(c.nombre)}${c.cargo ? ' · ' + esc(c.cargo) : ''}</option>`).join('')}</select>
      <select id="prSala">${opc.replace('value="plataformas"', 'value="plataformas" selected')}</select><button class="btn-rosa" data-pr-sentar>Sentar en la oficina</button></div>`
      : '<p class="sin-desc">Todas las cuentas sin ficha ya están en la oficina (o no hay).</p>'}
    <h3>En práctica ahora (${actuales.length})</h3>
    <div class="gente">${actuales.length ? actuales.map(p => `<div class="persona"><span class="avatar" style="background:#10b981">🎓</span>
      <span><b>${esc(p.nombre)}</b><small>${esc(p.cargo)}${p.sin_ficha ? ' · sin ficha' : ''}</small></span>
      ${p.real ? `<select data-asignar="${esc(p.id)}">${opc.replace(`value="${p.sala}"`, `value="${p.sala}" selected`)}${p.sin_ficha ? '<option value="FUERA">Sacar de la oficina</option>' : ''}</select>` : ''}</div>`).join('') : '<p class="sin-desc">Nadie todavía.</p>'}</div>
    <p class="pend-nota">Ojo: para que la vean, la cuenta debe tener el módulo «Oficina virtual» (Administración → su cuenta).</p></div>`);
}
if (D.puede_ordenar) { const b = btn('bPracticantes'); b.hidden = false; b.onclick = abrirPracticantes; }

// =====================================================================
// Pantalla completa (la oficina ocupa todo el monitor)
// =====================================================================
function pantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (document.documentElement.requestFullscreen?.() || Promise.reject()).catch(() => toast('Tu navegador no deja usar pantalla completa aquí', 'Prueba con F11'));
}
document.addEventListener('fullscreenchange', () => btn('bPantalla')?.classList.toggle('on', !!document.fullscreenElement));
if (btn('bPantalla')) btn('bPantalla').onclick = pantallaCompleta;

// =====================================================================
// Clics del panel (todo lo de convivir)
// =====================================================================
panel.addEventListener('click', async e => {
  const t = sel => e.target.closest(sel);
  let b;
  if ((b = t('[data-ev-tipo]'))) { b.parentElement.querySelectorAll('[data-ev-tipo]').forEach(x => x.classList.toggle('sel', x === b)); ajustarFormEv(); return; }
  if ((b = t('[data-ev-crear]'))) {
    const f = panel.querySelector('#formEv'), q = s => f.querySelector(s).value;
    const tipo = f.querySelector('[data-ev-tipo].sel')?.dataset.evTipo || 'FIESTA';
    const fecha = q('#evFecha'), desde = q('#evDesde'), hasta = q('#evHasta');
    if (!fecha || !desde || !hasta) { toast('Faltan datos', 'Indica el día y las horas'); return; }
    const ev = await crearEvento({ tipo, titulo: q('#evTitulo'), sala_id: q('#evSala'), festejado_id: tipo === 'CUMPLEANOS' ? q('#evFestejado') : '',
      descripcion: q('#evDesc'), inicio: new Date(`${fecha}T${desde}`).toISOString(), fin: new Date(`${fecha}T${hasta}`).toISOString() }, b);
    if (ev) abrirEventos();
    return;
  }
  if ((b = t('[data-rapido]'))) {
    const [tipo, min, sala] = b.dataset.rapido.split('|'), ahora = Date.now();
    const ev = await crearEvento({ tipo, sala_id: sala, inicio: new Date(ahora).toISOString(), fin: new Date(ahora + Number(min) * 60000).toISOString() }, b);
    if (ev) {
      if (tipo === 'PAUSA_ACTIVA') { iniciarRutina(); if (!A.control()) { const v = A.vistaSala(sala); A.volarA(v.t, v.dist, 1.4); } } // se ve a todos estirándose
      else { abrirEventos(); irA(sala); }
    }
    return;
  }
  if ((b = t('[data-ev-unir]'))) { unirse(b.dataset.evUnir, b); return; }
  if ((b = t('[data-ev-ir]'))) { irA(b.dataset.evIr); return; }
  if ((b = t('[data-ev-cancelar]'))) {
    if (!confirm('¿Cancelar este evento? Se les avisa a todos.')) return;
    const r = await api('cancelarEventoOficina', { evento_id: b.dataset.evCancelar }).catch(() => null);
    if (!r || !r.ok) { toast('No se pudo cancelar', (r && r.message) || ''); return; }
    await A.refrescarVivo(); sincronizar(true); toast('Evento cancelado'); refrescarPanel();
    return;
  }
  if (t('[data-pausa-guiada]')) { iniciarRutina(); return; }
  if (t('[data-rutina-sig]')) { if (rutina) pasoRutina(rutina.i + 1); return; }
  if (t('[data-rutina-fin]')) { terminarRutina(); abrirEventos(); return; }
  if (t('[data-musica]')) { tocarMusica(); return; }
  if ((b = t('[data-muro]'))) { const [tipo, id, ...tit] = b.dataset.muro.split('|'); abrirMuro(tipo, id, tit.join('|')); return; }
  if ((b = t('[data-emoji]'))) { const ta = panel.querySelector('#saludoTexto'); if (ta) { ta.value += b.dataset.emoji; ta.focus(); } return; }
  if ((b = t('[data-saludo-enviar]'))) {
    const [tipo, id, ...tit] = b.dataset.saludoEnviar.split('|'), texto = panel.querySelector('#saludoTexto').value.trim();
    if (!texto) { toast('Escribe tu saludo'); return; }
    b.disabled = true;
    const r = await api('dejarSaludoOficina', { para_tipo: tipo, para_id: id, texto }).catch(() => null);
    b.disabled = false;
    if (!r || !r.ok) { toast('No se publicó', (r && r.message) || ''); return; }
    toast('¡Publicado! 🎉'); if (tipo === 'CUMPLEANOS') { const c = cumples(); c.saludos = c.saludos || {}; c.saludos[id] = (c.saludos[id] || 0) + 1; }
    const pj = personas3D[id]; if (pj) emote(pj, '🎉');
    abrirMuro(tipo, id, tit.join('|'));
    return;
  }
  if ((b = t('[data-saludo-borrar]'))) {
    const [mid, tipo, id, ...tit] = b.dataset.saludoBorrar.split('|');
    if (!confirm('¿Borrar este saludo?')) return;
    const r = await api('borrarSaludoOficina', { mensaje_id: mid }).catch(() => null);
    if (!r || !r.ok) { toast('No se pudo borrar', (r && r.message) || ''); return; }
    abrirMuro(tipo, id, tit.join('|'));
    return;
  }
  if ((b = t('[data-volver-convivir]'))) { if (b.dataset.volverConvivir === 'cumples') abrirCumpleanos(); else abrirEventos(); return; }
  if ((b = t('[data-celebrar]'))) { abrirEventos({ tipo: 'CUMPLEANOS', sala: 'comedor', festejado: b.dataset.celebrar }); setTimeout(() => panel.querySelector('#formEv')?.scrollIntoView({ behavior: 'smooth' }), 50); return; }
  if ((b = t('[data-organizar-en]'))) { abrirEventos({ sala: b.dataset.organizarEn }); setTimeout(() => panel.querySelector('#formEv')?.scrollIntoView({ behavior: 'smooth' }), 50); return; }
  if ((b = t('[data-ver-persona]'))) { A.abrirPersona(b.dataset.verPersona); return; }
  if ((b = t('[data-c-guardar]')) || (b = t('[data-c-quitar]'))) {
    const f = b.closest('[data-cumple]'), quitar = b.hasAttribute('data-c-quitar');
    const persona = f.dataset.cumple || f.querySelector('[data-c-persona]')?.value;
    if (!persona) { toast('Elige a la persona'); return; }
    b.disabled = true;
    const r = await api('guardarCumpleanosOficina', { persona_id: persona, quitar, dia: Number(f.querySelector('[data-c-dia]').value), mes: Number(f.querySelector('[data-c-mes]').value) }).catch(() => null);
    b.disabled = false;
    if (!r || !r.ok) { toast('No se guardó', (r && r.message) || ''); return; }
    await A.refrescarVivo(); sincronizar(true);
    toast(quitar ? 'Cumpleaños quitado' : '🎂 Cumpleaños guardado', quitar ? '' : `${r.data.dia} de ${MESES[r.data.mes - 1]}`);
    abrirCumpleanos();
    return;
  }
  if ((b = t('[data-pr-sentar]'))) {
    const cuenta = panel.querySelector('#prCuenta').value, sala = panel.querySelector('#prSala').value;
    if (!cuenta) { toast('Elige la cuenta'); return; }
    b.disabled = true;
    const r = await api('asignarPuestoOficina', { persona_id: cuenta, sala_id: sala }).catch(() => null);
    if (!r || !r.ok) { b.disabled = false; toast('No se pudo', (r && r.message) || ''); return; }
    recargar();
  }
});
panel.addEventListener('click', e => { if (e.target.closest('[data-cerrar]')) { for (const id of ['bEventos', 'bCumples']) btn(id)?.classList.remove('on'); terminarRutina(); } }, true);
btn('bEventos').onclick = () => (btn('bEventos').classList.contains('on') && panel.classList.contains('abierto') ? (A.cerrarPanel(), btn('bEventos').classList.remove('on')) : abrirEventos());
btn('bCumples').onclick = () => (btn('bCumples').classList.contains('on') && panel.classList.contains('abierto') ? (A.cerrarPanel(), btn('bCumples').classList.remove('on')) : abrirCumpleanos());

// =====================================================================
// Invitaciones en vivo (alguien organizó algo, o te dejaron un saludo)
// =====================================================================
let invEl = null;
function invitacion(titulo, texto, acciones) {
  invEl?.remove();
  invEl = document.createElement('div'); invEl.className = 'invitacion';
  invEl.innerHTML = `<b>${esc(titulo)}</b><p>${esc(texto)}</p><div class="acc">${acciones.map((a, i) => `<button class="${i === 0 ? 'si' : ''}" data-i="${i}">${esc(a.txt)}</button>`).join('')}<button data-i="x">Ahora no</button></div>`;
  invEl.addEventListener('click', ev => { const b = ev.target.closest('[data-i]'); if (!b) return; const a = acciones[b.dataset.i]; invEl.remove(); invEl = null; if (a) a.fn(); });
  document.body.appendChild(invEl);
  const este = invEl; setTimeout(() => { if (invEl === este) { este.remove(); invEl = null; } }, 30000);
}
(G.canal.evento = G.canal.evento || []).push(ev => {
  const lista = D.vivo.eventos = (D.vivo.eventos || []).filter(x => x.evento_id !== ev.evento.evento_id);
  if (ev.accion !== 'cancelado') lista.push(ev.evento);
  lista.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  sincronizar(true); refrescarPanel();
  if (ev.accion === 'nuevo' && ev.evento.organizador_id !== yoId()) {
    const e = ev.evento, ti = TIPOS[e.tipo] || TIPOS.FIESTA, sala = (salaPorId[e.sala_id] || {}).nombre || '';
    const cuando = enCurso(e) ? `¡Ahora! en ${sala}` : `${diaTexto(e.inicio)} a las ${horaCorta(e.inicio)} en ${sala}`;
    invitacion(`${ti.ico} ${primer(e.organizador_nombre) || 'Alguien'} organizó «${e.titulo}»`, cuando, [
      { txt: enCurso(e) ? '¡Me uno!' : 'Voy', fn: () => unirse(e.evento_id) }, { txt: 'Ver', fn: () => abrirEventos() }]);
    hablar(`${primer(e.organizador_nombre)} organizó ${e.titulo}`);
  } else if (ev.accion === 'cambio' && ev.unirse && ev.quien && enCurso(ev.evento)) {
    toast(`${(TIPOS[ev.evento.tipo] || {}).ico || '🎉'} ${ev.quien} se unió`, ev.evento.titulo, 2500);
  } else if (ev.accion === 'cancelado') toast('Evento cancelado', ev.evento.titulo || '');
});
(G.canal.tarjeta = G.canal.tarjeta || []).push(ev => {
  if (ev.para_tipo !== 'CUMPLEANOS') return;
  const c = cumples(); c.saludos = c.saludos || {}; c.saludos[ev.para_id] = (c.saludos[ev.para_id] || 0) + 1;
  const pj = personas3D[ev.para_id]; if (pj) emote(pj, '💌');
  if (ev.para_id === yoId()) invitacion(`💌 ${ev.de} te dejó un saludo de cumpleaños`, '¡Feliz cumpleaños! 🎂', [{ txt: 'Ver mi tarjeta', fn: () => abrirMuro('CUMPLEANOS', yoId(), nombreDe(yoId())) }]);
});

// =====================================================================
// Teclas: T = chat · 1-8 = gestos (moviéndote)
// =====================================================================
const esCampo = el => el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
addEventListener('keydown', e => {
  if (esCampo(document.activeElement) || A.fps || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 't') { e.preventDefault(); abrirChat(true); return; }
  if (k === 'f' && !A.control()) { pantallaCompleta(); return; }
  if (A.control() && /^[1-8]$/.test(k)) hacerGesto(GESTOS[Number(k) - 1].k);
});

// =====================================================================
// Cada cuadro: globos que flotan, confeti, velas, animaciones y gestos visibles
// =====================================================================
let ultSync = 0;
G.cuadro.push((dt, t) => {
  if (performance.now() - ultSync > 1000) {
    ultSync = performance.now(); sincronizar(); barraGestos.hidden = !A.control() || A.fps;
    if (!panel.classList.contains('abierto')) for (const id of ['bEventos', 'bCumples']) btn(id)?.classList.remove('on');
  }
  for (const d of decorados.values()) {
    for (const gl of d.globos) gl.position.y = gl.userData.y0 + Math.sin(t * 1.3 + gl.userData.fase) * 0.08;
    for (const ll of d.llamas) ll.scale.y = 1.4 + Math.sin(t * 20 + ll.position.x * 50) * 0.35;
    if (d.bola) d.bola.rotation.y += dt * 0.9;
    if (d.confeti) {
      const pos = d.confeti.geometry.attributes.position, { vel, p } = d.confeti.userData;
      for (let i = 0; i < vel.length; i++) {
        let y = pos.getY(i) - vel[i] * dt;
        if (y < 0.02) y = 2.2;
        pos.setY(i, y); pos.setX(i, pos.getX(i) + Math.sin(t * 2 + i) * dt * 0.08);
      }
      pos.needsUpdate = true;
    }
  }
  for (const g of cumpleDeco.values()) { g.children.forEach(c => { if (c.userData.y0) c.position.y = c.userData.y0 + Math.sin(t * 1.3 + c.userData.fase) * 0.06; }); for (const ll of g.userData.llamas || []) ll.scale.y = 1.4 + Math.sin(t * 22) * 0.35; }
  moverAnimados(t);
});

// ---------- arranque ----------
sincronizar(true);
{
  const hoy = cumples().hoy.filter(id => personaPorId[id]);
  if (hoy.length) {
    const nombres = hoy.map(id => primer(nombreDe(id)));
    const soyYo = hoy.includes(yoId());
    setTimeout(() => {
      if (soyYo) { invitacion('🎂 ¡Feliz cumpleaños!', 'Todo el equipo puede verlo en la oficina. Mira tu tarjeta de saludos.', [{ txt: 'Ver mi tarjeta', fn: () => abrirMuro('CUMPLEANOS', yoId(), nombreDe(yoId())) }]); }
      else invitacion(`🎂 Hoy está de cumpleaños ${nombres.join(' y ')}`, 'Déjale un saludo en su tarjeta 🎉', [{ txt: 'Escribir saludo', fn: () => abrirMuro('CUMPLEANOS', hoy[0], nombreDe(hoy[0])) }, { txt: 'Ver', fn: abrirCumpleanos }]);
    }, 2500);
  } else {
    const ahora = vigentes().filter(enCurso).filter(e => !soyAsistente(e))[0];
    if (ahora) setTimeout(() => invitacion(`${(TIPOS[ahora.tipo] || {}).ico || '🎉'} Ahora: «${ahora.titulo}»`, `En ${(salaPorId[ahora.sala_id] || {}).nombre || ''} hasta las ${horaCorta(ahora.fin)}`, [{ txt: '¡Me uno!', fn: () => unirse(ahora.evento_id) }, { txt: 'Ver', fn: () => abrirEventos() }]), 2500);
  }
}
Object.assign(A, { abrirChat, abrirEventos, abrirCumpleanos, emote, globoSobre, animar, soltar, sincronizarConvivir: sincronizar });
