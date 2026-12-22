/**
 * podcast-vivo.js — lo que se mueve en podcast.html (Vida de Contratistas).
 *
 * - La voz levanta la obra: cada tramo de sonido es una torre y la grúa va
 *   sobre la que se está construyendo. Se usa con las voces de los invitados y,
 *   en vivo, con la de quien graba su audio.
 * - Video de portada, voces, puertas por perfil, portada con su nombre y la obra 3D.
 *
 * Todo es extra: si algo no carga (datos móviles, equipo antiguo, sin WebGL o con
 * «reducir movimiento»), la página se lee y se envía igual. podcast-publico.js
 * manda en el formulario y habla con esto por window.VdcVivo.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var QUIETO = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var RED = navigator.connection || {};
  var AHORRO = !!RED.saveData || /(^|-)2g$/.test(RED.effectiveType || '');
  var MOVIL = matchMedia('(max-width: 760px)').matches;
  var VERTICAL = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)').matches;
  var RUTA = 'assets/podcast/';

  // --- Ondas como edificios ---------------------------------------------------------------
  // alturas: 0 a 1 por torre. hasta: cuántas están encendidas (con decimales). grua: posición de la grúa.
  function dibujar(cv, alturas, hasta, c) {
    var an = cv.clientWidth, al = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!an || !al) return;
    if (cv.width !== Math.round(an * dpr) || cv.height !== Math.round(al * dpr)) { cv.width = Math.round(an * dpr); cv.height = Math.round(al * dpr); }
    var x = cv.getContext('2d'), n = alturas.length, w = an / n, ancho = Math.max(2, w * 0.74), base = al - 3, techo = al * 0.3, piso = Math.max(4, Math.min(8, al / 22));
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, an, al);
    x.fillStyle = c.linea; x.fillRect(0, base, an, 3);
    for (var i = 0; i < n; i++) {
      if (alturas[i] == null) continue;
      var pisos = Math.max(1, Math.round(alturas[i] * (base - techo) / piso)), izq = i * w + (w - ancho) / 2, on = i < hasta;
      for (var k = 0; k < pisos; k++) {
        x.fillStyle = on ? (k === pisos - 1 ? c.corona : c.on) : c.off;
        x.fillRect(izq, base - (k + 1) * piso + 1.5, ancho, piso - 1.5);
      }
    }
    if (c.grua == null) return;
    // Grúa: mástil al costado, pluma y cable sobre la torre en construcción.
    var gx = Math.max(10, Math.min(an - 6, (c.grua + 0.5) * w)), lado = gx > an * 0.55 ? -1 : 1, mx = gx + lado * Math.min(54, an * 0.13), y = al * 0.12;
    var h = alturas[Math.min(n - 1, Math.max(0, Math.floor(c.grua)))] || 0.05, tope = base - Math.max(1, Math.round(h * (base - techo) / piso)) * piso;
    x.strokeStyle = c.acero; x.lineWidth = 2.5; x.beginPath();
    x.moveTo(mx, base); x.lineTo(mx, y - 8); x.moveTo(mx + lado * 20, y); x.lineTo(gx - lado * 10, y); x.moveTo(mx + lado * 20, y); x.lineTo(mx, y - 8); x.lineTo(gx - lado * 10, y); x.stroke();
    x.lineWidth = 1.5; x.beginPath(); x.moveTo(gx, y); x.lineTo(gx, tope - 6); x.stroke();
    x.fillStyle = c.acero; x.fillRect(gx - 4, tope - 8, 8, 5);
  }
  var NOCHE = { on: '#FC6902', corona: '#F2B01E', off: '#4A4038', linea: '#6B5D50', acero: '#F2B01E' };
  function con(base, grua) { return { on: base.on, corona: base.corona, off: base.off, linea: base.linea, acero: base.acero, grua: grua }; }

  // --- Video de portada -------------------------------------------------------------------
  var video = $('vp-video'), pausa = $('vp-pausa'), pausado = false;
  if (!QUIETO && !AHORRO) {
    var partir = function () {
      video.src = RUTA + (VERTICAL ? 'portada-movil.mp4' : 'portada.mp4');
      video.addEventListener('playing', function () { video.classList.add('listo'); pausa.hidden = false; }, { once: true });
      video.play().catch(function () { /* queda la foto */ });
    };
    if (document.readyState === 'complete') partir(); else addEventListener('load', partir);
    pausa.addEventListener('click', function () {
      pausado = !pausado;
      if (pausado) video.pause(); else video.play().catch(function () {});
      pausa.textContent = pausado ? 'Seguir video' : 'Pausar video';
    });
    new IntersectionObserver(function (v) { if (!video.src || pausado) return; if (v[0].isIntersecting) video.play().catch(function () {}); else video.pause(); }).observe($('vp-hero'));
  }

  // --- Voces de los invitados (partes de sus capítulos ya publicados) ------------------------
  var VOCES = [
    { id: 'osvaldo', nombre: 'Osvaldo Muñoz', cargo: 'Inspector técnico de obra, capítulo 6', frase: 'Me invitó como ayudante de trazador. Y ahí cambió mi vida.',
      onda: [91, 99, 69, 61, 81, 88, 61, 8, 51, 55, 48, 46, 65, 28, 89, 71, 79, 80, 62, 50, 44, 52, 47, 66, 84, 72, 80, 90, 68, 63, 8, 9, 8, 40, 83, 65, 69, 33, 75, 79, 100, 80, 24, 22] },
    { id: 'miguel', nombre: 'Miguel Soto', cargo: '«El Badulake», ingeniero en prevención, capítulo 4', frase: 'Hola, yo soy Miguel Soto. Yo soy oriundo de la Región de Los Ríos.',
      onda: [16, 72, 66, 69, 90, 84, 72, 75, 58, 68, 70, 69, 68, 84, 75, 100, 64, 71, 50, 57, 81, 79, 78, 69, 77, 59, 85, 67, 43, 8, 64, 79, 71, 43, 72, 56, 64, 61, 85, 79, 69, 9, 12, 14] },
    { id: 'pablo', nombre: 'Pablo Sanhueza', cargo: 'Director de carrera de Construcción, capítulo 5', frase: 'El papá, el abuelo, la familia ya trabajaba en esta industria.',
      onda: [58, 61, 89, 42, 26, 66, 94, 76, 75, 70, 51, 60, 51, 83, 67, 17, 47, 75, 16, 43, 55, 16, 11, 76, 82, 87, 53, 76, 41, 74, 26, 47, 96, 85, 51, 100, 78, 63, 67, 79, 68, 75, 40, 8] }
  ];
  var son = new Audio(); son.preload = 'none';
  var cual = -1, playVoz = $('vp-voz-play');
  function ondaDe(v) { return v.onda.map(function (x) { return x / 100; }); }
  function pintarVoz() {
    var v = VOCES[cual], f = son.duration ? son.currentTime / son.duration : 0, n = v.onda.length;
    dibujar($('vp-voz-obra'), ondaDe(v), f * n, con(NOCHE, Math.min(n - 1, f * n)));
    if (!son.paused) requestAnimationFrame(pintarVoz);
  }
  function elegirVoz(i, sonar) {
    if (i !== cual) {
      cual = i; son.pause(); son.src = RUTA + 'voz-' + VOCES[i].id + '.m4a';
      var v = VOCES[i], caja = $('vp-voz-foto'), img = new Image();
      img.alt = v.nombre; img.width = 760; img.height = 840; img.src = RUTA + 'voz-' + v.id + '.webp';
      caja.appendChild(img);
      while (caja.children.length > 2) caja.removeChild(caja.firstChild);
      $('vp-voz-frase').textContent = '«' + v.frase + '»';
      $('vp-voz-nombre').textContent = v.nombre; $('vp-voz-cargo').textContent = v.cargo;
      [].forEach.call($('vp-voz-lista').children, function (b, k) { b.setAttribute('aria-pressed', String(k === i)); });
      pintarVoz();
    }
    if (sonar) son.play().catch(function () {});
  }
  $('vp-voz-lista').innerHTML = VOCES.map(function (v, i) {
    return '<button type="button" data-i="' + i + '" aria-pressed="false"><img src="' + RUTA + 'voz-' + v.id + '.webp" alt="" loading="lazy" width="56" height="56" /><span>' + v.nombre + '</span></button>';
  }).join('');
  $('vp-voz-lista').addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (b) elegirVoz(Number(b.getAttribute('data-i')), true); });
  function estadoPlay(b, suena) { b.classList.toggle('sonando', suena); }
  playVoz.addEventListener('click', function () { if (son.paused) son.play().catch(function () {}); else son.pause(); });
  son.addEventListener('play', function () { estadoPlay(playVoz, true); playVoz.setAttribute('aria-label', 'Pausar'); mio.pause(); pintarVoz(); });
  ['pause', 'ended'].forEach(function (x) { son.addEventListener(x, function () { estadoPlay(playVoz, false); playVoz.setAttribute('aria-label', 'Escuchar'); if (x === 'ended') son.currentTime = 0; pintarVoz(); }); });

  // --- Puertas y preguntas de ayuda ---------------------------------------------------------
  var GUION = {
    contratista: ['¿Cómo te llamas y en qué trabajas?', '¿Cómo llegaste a la construcción?', '¿Cuál ha sido la obra más difícil?', '¿Qué le dirías a alguien que recién parte?'],
    profesional: ['¿Quién eres y a qué te dedicas?', '¿Qué problema ves siempre en las obras?', '¿Qué aprendiste en terreno que no te enseñaron estudiando?', '¿De qué te gustaría conversar?'],
    proveedor: ['¿Quién eres y qué ofrece tu empresa?', '¿Qué problema le resuelves a una obra?', '¿Cómo partió tu empresa?', '¿Qué te gustaría que un contratista supiera?']
  };
  var perfil = 'contratista', preg = 0;
  function pintarGuion() {
    var L = GUION[perfil];
    $('vp-guion-n').textContent = grabando ? 'Pregunta ' + (preg + 1) + ' de ' + L.length : 'Puedes partir por aquí';
    $('vp-guion-p').textContent = L[preg];
    $('vp-guion-sig').textContent = grabando ? 'Siguiente pregunta' : 'Ver otra pregunta';
    $('vp-guion-sig').hidden = grabando && preg === L.length - 1;
  }
  $('vp-guion-sig').addEventListener('click', function () { preg = (preg + 1) % GUION[perfil].length; pintarGuion(); });
  function irAGrabar() {
    document.dispatchEvent(new CustomEvent('vdc:audio'));
    $('vp-formulario').scrollIntoView({ behavior: QUIETO ? 'auto' : 'smooth', block: 'start' });
  }
  $('vp-puertas').addEventListener('click', function (ev) {
    var b = ev.target.closest('.vp-puerta'); if (!b) return;
    perfil = b.getAttribute('data-perfil'); preg = 0; pintarGuion();
    [].forEach.call(this.children, function (x) { x.classList.toggle('elegida', x === b); });
    document.dispatchEvent(new CustomEvent('vdc:perfil', { detail: perfil }));
    irAGrabar();
  });
  document.addEventListener('click', function (ev) { if (ev.target.closest('[data-ir-audio]')) document.dispatchEvent(new CustomEvent('vdc:audio')); });

  // --- Grabadora: la voz en vivo ---------------------------------------------------------------
  var cvObra = $('vp-obra'), COLS = MOVIL ? 34 : 60, REPOSO = [], grabando = false, ctx = null, nivel = null, datos = null, tramos = [], actual = 0, desde = 0;
  for (var q = 0; q < COLS; q++) REPOSO.push(0.12 + 0.2 * Math.abs(Math.sin(q * 0.7) * Math.cos(q * 0.31)));
  var mio = new Audio(), miOnda = null, bOir = $('vp-oir');
  function reposo() { dibujar(cvObra, REPOSO, 0, con(NOCHE, COLS * 0.5)); }
  function resumir(L, n) {
    if (!L.length) return REPOSO;
    var r = []; for (var i = 0; i < n; i++) { var a = Math.floor(i * L.length / n), b = Math.max(a + 1, Math.floor((i + 1) * L.length / n)), m = 0; for (var k = a; k < b; k++) m = Math.max(m, L[k]); r.push(m); }
    return r;
  }
  function cicloGrabar(t) {
    if (!grabando) return;
    nivel.getFloatTimeDomainData(datos);
    var s = 0; for (var i = 0; i < datos.length; i++) s += datos[i] * datos[i];
    var h = Math.min(1, Math.max(0.05, Math.pow(Math.sqrt(s / datos.length) * 4, 0.8)));
    actual = Math.max(actual * 0.97, h);
    if (t - desde > 170) { tramos.push(actual); actual = 0.05; desde = t; }
    var L = tramos.slice(-(COLS - 3)), g = L.length; L.push(actual); while (L.length < COLS) L.push(null);
    dibujar(cvObra, L, COLS, con(NOCHE, g));
    requestAnimationFrame(cicloGrabar);
  }
  function pintarMio() {
    if (!miOnda) return;
    var f = mio.duration && isFinite(mio.duration) ? mio.currentTime / mio.duration : 0, suena = !mio.paused;
    dibujar(cvObra, miOnda, suena || mio.currentTime ? f * COLS : COLS, con(NOCHE, suena ? Math.min(COLS - 1, f * COLS) : null));
    if (suena) requestAnimationFrame(pintarMio);
  }
  bOir.addEventListener('click', function () { if (mio.paused) mio.play().catch(function () {}); else mio.pause(); });
  mio.addEventListener('play', function () { son.pause(); estadoPlay(bOir, true); bOir.querySelector('span').textContent = 'Pausar'; pintarMio(); });
  ['pause', 'ended'].forEach(function (x) { mio.addEventListener(x, function () { estadoPlay(bOir, false); bOir.querySelector('span').textContent = 'Escucharme'; if (x === 'ended') mio.currentTime = 0; pintarMio(); }); });

  var fija = $('vp-fija'), cabinaVisible = false, heroVisible = true, cierreVisible = false, activa = false;
  function verFija() { fija.hidden = !activa || cabinaVisible || heroVisible || cierreVisible; }
  new IntersectionObserver(function (v) { cabinaVisible = v[0].isIntersecting; verFija(); }).observe($('vp-formulario'));
  new IntersectionObserver(function (v) { heroVisible = v[0].isIntersecting; verFija(); }).observe($('vp-hero'));

  new IntersectionObserver(function (v) { cierreVisible = v[0].isIntersecting; verFija(); }).observe(document.querySelector('.vp-cierre'));

  window.VdcVivo = {
    // El formulario ya cargó: ¿se puede invitar a grabar?
    listo: function (si) { activa = si; [].forEach.call(document.querySelectorAll('.vp-cierre, .vp-puertas, .vp-tuya'), function (x) { x.hidden = !si; }); verFija(); if (!miOnda) reposo(); },
    grabar: function (flujo) {
      son.pause(); mio.pause(); miOnda = null; tramos = []; actual = 0; desde = performance.now(); grabando = true; preg = 0; pintarGuion();
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume();
        nivel = ctx.createAnalyser(); nivel.fftSize = 1024; datos = new Float32Array(1024); ctx.createMediaStreamSource(flujo).connect(nivel);
        requestAnimationFrame(cicloGrabar);
      } catch (err) { /* se graba igual, sin dibujo */ }
    },
    finGrabar: function () { if (!grabando) return; grabando = false; pintarGuion(); if (ctx) { ctx.close(); ctx = null; } },
    conAudio: function (url, blob) {
      mio.src = url; bOir.hidden = false;
      if (tramos.length) { miOnda = resumir(tramos, COLS); tramos = []; requestAnimationFrame(pintarMio); return; }
      // Archivo elegido: se leen sus niveles; si el navegador no puede, queda una línea pareja.
      miOnda = REPOSO.map(function () { return 0.3; }); pintarMio();
      var C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (C) blob.arrayBuffer().then(function (b) { return new C(1, 1, 22050).decodeAudioData(b); }).then(function (a) {
        var d = a.getChannelData(0), L = [], paso = Math.floor(d.length / COLS), max = 0.001;
        for (var i = 0; i < COLS; i++) { var s = 0, n = 0; for (var k = i * paso; k < (i + 1) * paso; k += 16) { s += d[k] * d[k]; n++; } L.push(Math.sqrt(s / n)); max = Math.max(max, L[i]); }
        miOnda = L.map(function (x) { return Math.max(0.05, x / max); }); pintarMio();
      }).catch(function () {});
    },
    sinAudio: function () { mio.pause(); miOnda = null; bOir.hidden = true; if (!grabando) reposo(); },
    // Al enviar: papel picado con los colores del podcast, una sola vez.
    celebrar: function () {
      if (QUIETO) return;
      var cv = document.createElement('canvas'), x = cv.getContext('2d'), an = cv.width = innerWidth, al = cv.height = innerHeight, t0 = performance.now(), P = [];
      cv.className = 'vp-fiesta'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
      for (var i = 0; i < 110; i++) P.push({ x: an / 2, y: al * 0.62, vx: (Math.random() - 0.5) * an * 0.022, vy: -al * (0.012 + Math.random() * 0.016), g: Math.random() * 6, c: ['#FC6902', '#F2B01E', '#FFFFFF', '#D52B1E', '#1C3F94'][i % 5], w: 6 + Math.random() * 8 });
      (function sigue(t) {
        x.clearRect(0, 0, an, al);
        P.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vy += al * 0.00042; p.vx *= 0.985; p.g += 0.12; x.save(); x.translate(p.x, p.y); x.rotate(p.g); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2 * Math.abs(Math.cos(p.g))); x.restore(); });
        if (t - t0 < 2800) requestAnimationFrame(sigue); else cv.remove();
      })(t0);
    }
  };

  // --- Su nombre en la portada -------------------------------------------------------------------
  var nT = $('vp-tuya-nombre'), oT = $('vp-tuya-oficio');
  function portada() {
    var t = $('vp-tuya-n'), a = 1, alto = $('vp-cap-tuyo').clientHeight;
    t.textContent = nT.value.trim() || 'Tu nombre'; $('vp-tuya-o').textContent = oT.value.trim() || 'Tu oficio';
    // Se achica hasta que ninguna palabra se corte y quepa en la portada.
    do { t.style.setProperty('--ajuste', a); a -= 0.06; } while (alto && a > 0.25 && (t.scrollWidth > t.clientWidth + 1 || t.parentNode.offsetHeight > alto * 0.74));
  }
  [nT, oT].forEach(function (i) {
    i.addEventListener('input', portada);
    // Lo que escribió aquí le ahorra escribirlo al enviar.
    i.addEventListener('change', function () {
      var k = i === nT ? 'nombre' : 'cargo';
      ['vp-form-audio', 'vp-form-llamada', 'vp-form'].forEach(function (f) { var c = $(f).elements[k]; if (c && !c.value) c.value = i.value.trim(); });
    });
  });

  // --- Obra 3D: se carga solo al acercarse, y solo si el equipo puede ---------------------------------
  var sec = $('vp-obra3d'), pisos = $('vp-pisos').children, obra = null;
  function puede3d() {
    if (QUIETO || AHORRO || (navigator.deviceMemory && navigator.deviceMemory < 3)) return false;
    try { var g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; var x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; } catch (err) { return false; }
  }
  function avance() { var r = sec.getBoundingClientRect(), largo = r.height - innerHeight; return Math.min(1, Math.max(0, -r.top / largo)) * 4; }
  function alBajar() {
    var p = avance(), i = Math.min(3, Math.floor(p));
    if (obra) obra.avance(p);
    [].forEach.call(pisos, function (li, k) { li.classList.toggle('actual', k === i); li.classList.toggle('hecho', k < i); li.style.setProperty('--p', Math.min(1, Math.max(0, p - k))); });
  }
  if (puede3d()) {
    sec.classList.add('con-3d');
    var carga = new IntersectionObserver(function (v) {
      if (!v[0].isIntersecting) return;
      carga.disconnect();
      import('./podcast-obra3d.js').then(function (m) {
        obra = m.montar($('vp-obra3d-lienzo'), { logo: RUTA + 'logo-vdc.webp', movil: MOVIL });
        window.VdcVivo.obra = obra; obra.fijar(avance()); sec.classList.add('lista');
        new IntersectionObserver(function (w) { obra.ver(w[0].isIntersecting && !document.hidden); }).observe(sec);
      }).catch(function () { sec.classList.remove('con-3d'); });
    }, { rootMargin: '900px 0px' });
    carga.observe(sec);
    addEventListener('scroll', alBajar, { passive: true }); alBajar();
  }

  elegirVoz(0, false); pintarGuion(); reposo(); portada();
  if (document.fonts) document.fonts.ready.then(portada);
  var tRed; addEventListener('resize', function () { clearTimeout(tRed); tRed = setTimeout(function () { pintarVoz(); if (miOnda) pintarMio(); else if (!grabando) reposo(); portada(); }, 120); });
})();
