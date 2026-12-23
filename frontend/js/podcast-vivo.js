/**
 * podcast-vivo.js — lo que se mueve en podcast.html (Vida de Contratistas).
 *
 * - La voz levanta la obra: cada tramo de sonido es una torre y la grúa va
 *   sobre la que se está construyendo. Se usa con las voces de los invitados y,
 *   en vivo, con la de quien graba su audio.
 * - Película de portada (cuadros de Blender que avanzan al bajar), voces, puertas por
 *   perfil, portada con su nombre y los pasos que cuelgan de la grúa.
 *
 * Todo es extra: si algo no carga (datos móviles, equipo antiguo, o con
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

  // --- Película de portada ------------------------------------------------------------------
  // Cuadros hechos en Blender que avanzan al bajar. Se bajan de a poco (primero uno de cada ocho) y solo se
  // descomprimen los que están cerca, para que un celular sencillo no se quede sin memoria.
  var film = $('vp-hero'), escena = $('vp-escena'), avanceFilm = 0, verFijaFilm = function () {};
  var PEL = VERTICAL ? { n: 106, an: 720, al: 1280, pre: 'm', tv: [0.2009, 0.354, 0.4206, 0.1331] } : { n: 104, an: 1600, al: 900, pre: 'd', tv: [0.3371,0.2076,0.3267,0.3264] };
  // Recorrido de la cámara (sale de Blender, tv.json): centro x, centro y y ancho de la pantalla del set en cada cuadro, en diezmilésimas.
  PEL.ruta = VERTICAL
    ? [5854,5119,784,5844,5121,788,5833,5121,793,5823,5122,797,5814,5123,802,5803,5123,806,5793,5124,810,5782,5125,814,5772,5124,819,5760,5125,823,5749,5125,827,5738,5126,832,5726,5125,836,5714,5126,840,5703,5127,845,5691,5128,850,5679,5129,855,5667,5130,860,5655,5131,865,5641,5132,871,5630,5134,877,5617,5136,883,5604,5138,890,5591,5141,897,5577,5144,904,5564,5147,912,5551,5152,921,5536,5156,930,5522,5162,940,5506,5168,950,5491,5176,961,5473,5185,973,5455,5195,986,5437,5206,999,5417,5218,1013,5396,5231,1028,5375,5244,1044,5352,5258,1060,5330,5274,1078,5306,5290,1095,5282,5307,1114,5257,5324,1134,5232,5341,1154,5206,5359,1175,5180,5376,1197,5154,5394,1219,5126,5412,1242,5100,5428,1266,5074,5445,1291,5047,5461,1316,5022,5476,1342,4997,5489,1368,4973,5500,1395,4949,5511,1422,4928,5519,1450,4908,5524,1478,4889,5527,1506,4874,5526,1536,4860,5523,1566,4849,5516,1598,4840,5507,1631,4832,5495,1666,4827,5480,1702,4823,5462,1739,4821,5442,1778,4820,5421,1818,4821,5396,1859,4823,5370,1903,4825,5341,1948,4827,5310,1994,4830,5279,2042,4833,5246,2092,4837,5212,2143,4839,5176,2196,4841,5140,2251,4841,5104,2307,4839,5068,2364,4836,5033,2423,4831,4998,2483,4822,4966,2543,4810,4934,2605,4795,4904,2667,4778,4875,2730,4759,4846,2793,4736,4818,2856,4712,4790,2920,4686,4762,2983,4657,4736,3048,4627,4710,3112,4597,4683,3177,4564,4656,3241,4531,4630,3307,4496,4604,3372,4462,4577,3438,4427,4551,3503,4392,4523,3570,4357,4495,3636,4323,4466,3703,4289,4437,3770,4257,4405,3838,4226,4373,3905,4197,4340,3974,4170,4305,4042,4147,4271,4103,4128,4238,4158,4112,4206,4206]
    : [7147,6801,447,7132,6793,450,7116,6784,453,7100,6776,456,7084,6766,459,7066,6755,462,7047,6744,464,7029,6731,467,7009,6719,470,6989,6706,472,6969,6693,475,6948,6678,478,6927,6663,481,6904,6648,483,6881,6631,486,6859,6614,489,6835,6596,492,6812,6578,496,6788,6560,499,6764,6541,503,6738,6521,507,6714,6500,511,6688,6479,515,6662,6457,520,6636,6436,525,6609,6413,531,6582,6389,536,6555,6365,543,6526,6340,550,6496,6313,557,6464,6284,565,6430,6252,574,6394,6219,583,6355,6183,593,6314,6145,603,6271,6104,614,6226,6061,626,6178,6017,638,6129,5969,651,6077,5919,665,6023,5867,679,5967,5812,694,5909,5755,710,5849,5696,726,5788,5634,743,5725,5571,761,5661,5508,780,5597,5443,799,5532,5376,819,5466,5310,840,5401,5243,861,5337,5177,883,5274,5112,905,5213,5050,928,5156,4989,951,5102,4933,975,5052,4881,998,5008,4834,1023,4970,4793,1049,4936,4757,1075,4907,4727,1102,4884,4701,1130,4866,4680,1159,4852,4663,1190,4843,4651,1221,4838,4643,1253,4837,4639,1286,4839,4638,1320,4845,4639,1355,4853,4643,1392,4864,4649,1429,4877,4656,1468,4891,4664,1508,4906,4672,1550,4920,4679,1592,4934,4684,1636,4947,4687,1682,4956,4686,1728,4964,4680,1777,4965,4670,1826,4963,4652,1877,4958,4630,1929,4953,4607,1982,4951,4582,2035,4949,4556,2089,4948,4530,2145,4948,4501,2200,4949,4471,2257,4950,4439,2314,4954,4406,2373,4956,4371,2432,4960,4334,2491,4964,4294,2552,4969,4253,2614,4974,4210,2676,4979,4164,2739,4984,4116,2803,4988,4065,2868,4993,4013,2934,4996,3958,3000,5000,3899,3068,5002,3839,3136,5003,3775,3204,5005,3708,3267];
  var FOTO = { an: 1920, al: 806, x: 570, y: 14, w: 746 }; // dónde está la pantalla en la foto real del set
  var tramo = function (x, a, b) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  var mezcla = function (a, b, t) { return a + (b - a) * t; };
  function nombreTv(n) {
    var t = $('vp-tv-n'), a = 1; t.textContent = String(n || '').trim() || 'Tú';
    do { t.style.setProperty('--ajuste', a); a -= 0.05; } while (a > 0.2 && t.clientWidth && (t.scrollWidth > t.clientWidth + 1 || t.offsetHeight > t.parentNode.clientHeight * 0.62));
  }
  // Un nombre largo achica el título hasta que quepa: ninguna palabra se corta.
  function ajustarTitulo() { var h = $('vp-saludo'), a = 1; do { h.style.setProperty('--ajuste', a); a -= 0.04; } while (a > 0.3 && h.scrollWidth > h.clientWidth + 1); }
  document.addEventListener('vdc:nombre', function (ev) { nombreTv(ev.detail); ajustarTitulo(); });
  // Cada frase se parte en palabras que suben desde su renglón.
  [].forEach.call(document.querySelectorAll('.vp-toma--frase, .vp-toma__grande'), function (el) {
    el.innerHTML = el.textContent.trim().split(/\s+/).map(function (w) { return '<span class="vp-pal"><span>' + w + '</span></span>'; }).join(' ');
  });
  if (!QUIETO && window.createImageBitmap && window.fetch) (function () {
    film.classList.add('con-film');
    var cv = $('vp-film-lienzo'), x = cv.getContext('2d', { alpha: false }), real = $('vp-film-real'), tv = $('vp-tv'), N = PEL.n, AN = 0, AL = 0, dpr = 1;
    var velos = { v: $('vp-velo-v'), c: $('vp-velo-c'), h: $('vp-velo-h'), fin: $('vp-velo-fin') };
    var bruto = [], listo = [], abriendo = [], enCurso = 0, act = 0, meta = 0, antes = 0, corre = false, visto = true, ultimo = '', cx = 0, cy = 0, mx = 0, my = 0, inicio = 0;
    var tomas = [].map.call(document.querySelectorAll('.vp-toma'), function (el) { return { el: el, de: Number(el.dataset.de), a: Number(el.dataset.a), pal: [].slice.call(el.querySelectorAll('.vp-pal > span')) }; });
    // Con el dedo, la imagen va pegada al gesto; la rueda del mouse avanza a saltos y necesita suavizarse.
    var SUAVE = matchMedia('(pointer: coarse)').matches ? 22 : 80;
    // Orden de bajada: grueso primero, para poder recorrerla entera cuanto antes.
    var orden = [], ya = {}, saltos = AHORRO ? [12, 6] : [8, 4, 2, 1];
    [0, N - 1].forEach(function (i) { orden.push(i); ya[i] = 1; });
    saltos.forEach(function (s) { for (var i = 0; i < N; i += s) if (!ya[i]) { ya[i] = 1; orden.push(i); } });
    function bajar() {
      var i = orden.shift(); if (i === undefined) return;
      fetch(RUTA + 'pelicula/' + PEL.pre + ('00' + (i + 1)).slice(-3) + '.webp').then(function (r) { if (!r.ok) throw r; return r.blob(); })
        .then(function (b) { bruto[i] = b; abrir(); }).catch(function () {}).then(bajar);
    }
    // Cuadros descomprimidos: uno de cada ocho queda siempre a mano (así un gesto rápido nunca se queda sin imagen)
    // y alrededor se abren los que vienen, en el sentido en que se baja. Se piden de a pocos: lo que ya pasó no hace fila.
    var foco = 0, sentido = 1, HOLGURA = (navigator.deviceMemory || 0) >= 6 && VERTICAL ? 20 : 10, ATRAS = 5;
    function fijo(j) { return j % 8 === 0 || j === N - 1; }
    function falta(j) { return j >= 0 && j < N && bruto[j] && !listo[j] && !abriendo[j]; }
    function siguiente() {
      var k, j;
      for (k = 0; k <= 3; k++) { if (falta(j = foco + k * sentido)) return j; if (falta(j = foco - k * sentido)) return j; }
      for (j = 0; j < N; j += 8) if (falta(j)) return j;
      if (falta(N - 1)) return N - 1;
      for (k = 4; k <= HOLGURA; k++) { if (falta(j = foco + k * sentido)) return j; if (k <= ATRAS && falta(j = foco - k * sentido)) return j; }
      return -1;
    }
    function lejos(j) { return !fijo(j) && Math.abs(j - foco) > HOLGURA + 4; }
    function abrir() {
      while (enCurso < 4) {
        var j = siguiente(); if (j < 0) return;
        (function (j) {
          abriendo[j] = true; enCurso++;
          createImageBitmap(bruto[j]).then(function (m) { if (lejos(j)) m.close(); else { listo[j] = m; if (Math.abs(j - cua) < 9) { ultimo = ''; despertar(); } } }).catch(function () { bruto[j] = null; })
            .then(function () { abriendo[j] = false; enCurso--; abrir(); });
        })(j);
      }
    }
    function enfocar(c) {
      if (c === foco && listo[c]) return;
      if (c !== foco) sentido = c > foco ? 1 : -1;
      foco = c;
      for (var i = 0; i < N; i++) if (listo[i] && lejos(i)) { listo[i].close(); listo[i] = null; }
      abrir();
    }
    // El de atrás primero: agrandarlo un poco siempre cubre la pantalla entera.
    function cerca(i) { for (var k = 0; k < N; k++) { if (listo[i - k]) return i - k; if (listo[i + k]) return i + k; } return -1; }
    var base = 0, largo = 1, final = null;
    function medir() {
      AN = escena.clientWidth; AL = escena.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
      base = film.getBoundingClientRect().top + scrollY; largo = Math.max(1, film.offsetHeight - AL);
      // No hace falta más detalle que el que trae el cuadro.
      dpr = Math.min(dpr, Math.max(1, (PEL.al * 1.15) / AL)); cv.width = Math.round(AN * dpr); cv.height = Math.round(AL * dpr); ultimo = '';
      // La pantalla con el nombre y la foto real tienen su tamaño final desde el principio: después solo se mueven.
      var c = caja(1), r = PEL.tv, tw = r[2] * c.w, wf = VERTICAL ? AL * 0.5 / FOTO.al * FOTO.an : AN * 1.02;
      final = { tw: tw, wf: wf, xf: VERTICAL ? Math.min(0, AN * 0.5 - wf * 0.225) : (AN - wf) / 2 };
      tv.style.width = tw + 'px'; tv.style.height = r[3] * c.h + 'px'; nombreTv($('vp-tv-n').textContent);
      real.style.width = wf + 'px'; real.style.height = wf * FOTO.al / FOTO.an + 'px';
      alBajar();
    }
    function caja(f) { var e = Math.max(AN / PEL.an, AL / PEL.al) * 1.015, w = PEL.an * e, h = PEL.al * e; return { x: (AN - w) / 2 + cx, y: (AL - h) * mezcla(0.5, 0.04, f) + cy, w: w, h: h }; }
    // Solo se escribe lo que cambió.
    function mover(el, s) { if (el._t !== s) { el._t = s; el.style.transform = s; } }
    function poner(el, q) { q = Math.round(q * 1000) / 1000; if (el._o !== q) { var v = q > 0.001; if (v !== (el._o > 0.001) || el._o === undefined) el.style.visibility = v ? 'visible' : 'hidden'; el._o = q; el.style.opacity = q; } }
    var T0 = tramo(0, -0.14, 1.06), T1 = tramo(1, -0.14, 1.06), cua = 0;
    function cuadroDe(p) { return (tramo(Math.min(1, p / 0.80), -0.14, 1.06) - T0) / (T1 - T0) * (N - 1); }
    // Por dónde va la cámara en un punto cualquiera, también entre dos cuadros: centro y ancho de la pantalla del set.
    function camara(i) { var a = Math.floor(i), b = Math.min(N - 1, a + 1), m = i - a, R = PEL.ruta; return [mezcla(R[a * 3], R[b * 3], m) / 1e4, mezcla(R[a * 3 + 1], R[b * 3 + 1], m) / 1e4, mezcla(R[a * 3 + 2], R[b * 3 + 2], m) / 1e4]; }
    // Dibuja un cuadro llevado hasta donde va la cámara: entre uno y otro el movimiento sigue, no salta.
    function cuadro(j, c, r, fondo) {
      var o = camara(j), s = r[2] / o[2]; if (fondo && s < 1) s = 1;
      var w = c.w * s, h = c.h * s, X = c.x + c.w * (r[0] - o[0] * s), Y = c.y + c.h * (r[1] - o[1] * s);
      if (fondo) { X = Math.min(0, Math.max(AN - w, X)); Y = Math.min(0, Math.max(AL - h, Y)); }
      x.drawImage(listo[j], X, Y, w, h);
    }
    function pintar() {
      var p = act, f = Math.min(1, p / 0.80), i = Math.floor(cua), m = cua - i;
      enfocar(Math.round(cua));
      var c = caja(f), r = camara(cua), a = cerca(i), b = m > 0.01 && a === i && listo[i + 1] ? i + 1 : -1, clave = a + ',' + b + ',' + cua.toFixed(3) + ',' + c.x.toFixed(1) + ',' + c.y.toFixed(1);
      if (a >= 0 && clave !== ultimo) {
        if (!ultimo) cv.style.opacity = 1;
        ultimo = clave; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; cuadro(a, c, r, true);
        if (b >= 0) { x.globalAlpha = m; cuadro(b, c, r, false); }
      }
      // La pantalla del set se enciende con su nombre.
      var on = tramo(p, 0.70, 0.76), tw = r[2] * c.w, tx = c.x + r[0] * c.w - tw / 2, ty = c.y + r[1] * c.h - PEL.tv[3] / PEL.tv[2] * r[2] * c.h / 2, enTv = on > 0 && cua > N - 1.6;
      if (enTv) { mover(tv, 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + (tw / final.tw).toFixed(4) + ')'); if (tv._c !== on) { tv._c = on; tv.style.clipPath = on === 1 ? 'none' : 'inset(' + (50 - 50 * on) + '% 0)'; } }
      poner(tv, enTv ? 1 : 0);
      // De la silla vacía a la conversación: la foto real calza con la pantalla y ocupa su lugar.
      var q = tramo(p, 0.865, 0.91), z = tramo(p, 0.88, 1);
      if (p > 0.6) { var e = tw / FOTO.w; mover(real, 'translate(' + mezcla(tx - FOTO.x * e, final.xf, z).toFixed(1) + 'px,' + mezcla(ty - FOTO.y * e, 0, z).toFixed(1) + 'px) scale(' + (mezcla(FOTO.an * e, final.wf, z) / final.wf).toFixed(4) + ')'); }
      // Desde un poco antes queda puesta, invisible a la vista, para que aparecer no cueste un tirón.
      poner(real, p > 0.6 ? Math.max(0.002, q) : 0);
      poner(velos.fin, tramo(p, 0.89, 0.94)); poner(velos.v, 1 - tramo(p, 0.06, 0.13)); poner(velos.c, tramo(p, 0.70, 0.78));
      poner(velos.h, tramo(p, 0.14, 0.19) * (1 - tramo(p, 0.54, 0.60)));
      var sin = p < 0.1 || (p > 0.7 && p < 0.89); if (escena._s !== sin) { escena._s = sin; escena.classList.toggle('sin-atajo', sin); }
      tomas.forEach(function (t) {
        var ent = t.de < 0 ? 1 : Math.min(1, Math.max(0, (p - t.de) / 0.055)), sal = Math.min(1, Math.max(0, (p - t.a) / 0.045)), viva = ent > 0.4 && sal < 0.5;
        poner(t.el, Math.min(t.pal.length ? (ent > 0 ? 1 : 0) : ent, 1) * (1 - sal));
        if (t.viva !== viva) { t.viva = viva; t.el.classList.toggle('viva', viva); }
        t.pal.forEach(function (w, k) { var u = tramo(ent, k / t.pal.length * 0.55, k / t.pal.length * 0.55 + 0.45); mover(w, 'translateY(' + ((1 - u) * 108).toFixed(1) + '%)'); });
        if (t.de < 0) mover(t.el, 'translateY(' + (-sal * 46).toFixed(1) + 'px)');
      });
    }
    var gesto = 0;
    function paso(t) {
      if (!visto) { corre = false; return; }
      var dt = Math.min(60, Math.max(1, t - antes)); antes = t;
      if (!inicio) inicio = t;
      // Al abrir, la grúa ya se está moviendo: la escena avanza sola un poco, sin que nadie toque nada.
      var intro = t - inicio < 5300, solo = 0.055 * (1 - Math.pow(1 - Math.min(1, (t - inicio) / 5200), 3)), quiere = Math.max(meta, solo), k = 1 - Math.exp(-dt / SUAVE);
      act += (quiere - act) * k; if (Math.abs(quiere - act) < 0.0002) act = quiere;
      // Mientras se mueve, el cuadro sigue al dedo; al soltar, se acomoda en uno entero: quieto, se ve nítido.
      var suelto = act === quiere && t - gesto > 120 && (!intro || meta > solo), dest = suelto ? Math.round(cuadroDe(act)) : cuadroDe(act);
      if (suelto || Math.abs(dest - cua) < 1) { cua += (dest - cua) * (1 - Math.exp(-dt / (suelto ? 90 : 18))); if (Math.abs(dest - cua) < 0.01) cua = dest; } else cua = dest;
      cx += (mx - cx) * k * 0.5; cy += (my - cy) * k * 0.5; avanceFilm = act; verFijaFilm(); pintar();
      if (!suelto || cua !== dest || Math.abs(mx - cx) + Math.abs(my - cy) > 0.05 || intro) requestAnimationFrame(paso); else corre = false;
    }
    function despertar() { if (corre || !visto) return; corre = true; antes = performance.now(); requestAnimationFrame(paso); }
    function alBajar() { meta = Math.min(1, Math.max(0, (scrollY - base) / largo)); gesto = performance.now(); despertar(); }
    // Se baja solo cuando la portada está a la vista: quien entra directo a grabar no gasta datos en ella.
    var partio = false;
    function partir() {
      if (partio) return; partio = true;
      var ya_ = function () { setTimeout(function () {
        if (!visto) { partio = false; return; }
        for (var i = 0; i < 10; i++) bajar();
        var foto = real.querySelector('img'); foto.loading = 'eager'; if (foto.decode) foto.decode().catch(function () {});
      }, 60); };
      if (document.readyState === 'complete') ya_(); else addEventListener('load', ya_);
    }
    addEventListener('scroll', alBajar, { passive: true });
    new IntersectionObserver(function (v) { visto = v[0].isIntersecting; if (visto) { alBajar(); partir(); } }).observe(film);
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) escena.addEventListener('pointermove', function (ev) { mx = (0.5 - ev.clientX / AN) * AN * 0.012; my = (0.5 - ev.clientY / AL) * AL * 0.010; despertar(); });
    if (window.ResizeObserver) new ResizeObserver(medir).observe(escena); else addEventListener('resize', medir);
    medir();
    window.VdcFilm = { n: N, estado: function () { return { act: act, bajados: bruto.filter(Boolean).length, abiertos: listo.filter(Boolean).length }; } };
  })();
  nombreTv('');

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
  // En la película el botón acompaña desde que se va el título; donde ya hay uno en pantalla, no se repite.
  function verFija() { var p = avanceFilm, film_ = heroVisible && (p < 0.13 || (p > 0.70 && p < 0.90)), h = !activa || cabinaVisible || film_ || cierreVisible; if (fija.hidden !== h) fija.hidden = h; }
  verFijaFilm = verFija;
  new IntersectionObserver(function (v) { cabinaVisible = v[0].isIntersecting; verFija(); }).observe($('vp-formulario'));
  new IntersectionObserver(function (v) { heroVisible = v[0].isIntersecting; verFija(); }).observe($('vp-hero'));

  new IntersectionObserver(function (v) { cierreVisible = v[0].isIntersecting; verFija(); }).observe(document.querySelector('.vp-cierre'));

  window.VdcVivo = {
    // El formulario ya cargó: ¿se puede invitar a grabar?
    listo: function (si) { activa = si; [].forEach.call(document.querySelectorAll('.vp-cierre, .vp-puertas, .vp-tuya, .vp-film [data-ir-audio]'), function (x) { x.hidden = !si; }); verFija(); if (!miOnda) reposo(); },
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
    if (nT.value.trim()) nombreTv(nT.value);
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

  // --- Los pasos bajan colgados de la grúa, una sola vez --------------------------------------------
  var izaje = $('vp-izaje');
  if (!QUIETO && window.IntersectionObserver) {
    izaje.classList.add('en-alto');
    var baja = new IntersectionObserver(function (v) { if (!v[0].isIntersecting) return; baja.disconnect(); izaje.classList.add('abajo'); }, { threshold: 0.3 });
    baja.observe(izaje);
  }

  elegirVoz(0, false); pintarGuion(); reposo(); portada();
  if (document.fonts) document.fonts.ready.then(function () { portada(); ajustarTitulo(); nombreTv($('vp-tv-n').textContent); });
  var tRed; addEventListener('resize', function () { clearTimeout(tRed); tRed = setTimeout(function () { pintarVoz(); if (miOnda) pintarMio(); else if (!grabando) reposo(); portada(); ajustarTitulo(); }, 120); });
})();
