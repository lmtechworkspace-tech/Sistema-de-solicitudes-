/**
 * encargos-v2.js — Encargos (26-12-2026). Reemplaza la pantalla «Dotación GDE».
 *
 * Quien revisa: sus encargos y la planilla completa, donde marca, anota y pregunta. Con una sola pantalla, una ventana
 * chica queda encima de GDE con los datos de la persona y las marcas.
 * La supervisión: Empresas (avance de todo), Dudas y Reporte. Los permisos los decide backend/logica/encargos.js.
 * Vive en el menú (abrir) y dentro del Dpto. de Plataformas (montar).
 */
(function () {
  'use strict';

  var U = UIv2;
  var raiz_ = null, ctx_ = {}, p_ = null, h_ = null, rep_ = null, v_ = 'ini', aq_ = null, fl_ = 'pen', modo_ = '', mot_ = 'CONTRATO', bus_ = '', fe_ = '', fp_ = '', nue_ = null, rango_ = { desde: '', hasta: '' }, turno_ = 0, cola_ = Promise.resolve(), enCola_ = 0, notas_ = {}, tn_ = null, ant_ = '', pip_ = null, sep_ = {};
  var KL = { R: 'ok', I: 'in', C: 'co', F: 'fi', D: 'du', X: 're', '-': '' };
  var EST = { CERRADO: ['Cerrada', 'ok'], POR_REVISAR: ['Por revisar', 'co'], SIN_ASIGNAR: ['Sin asignar', 're'], DEVUELTO: ['Devuelta', 're'], SIN_EMPEZAR: ['Sin empezar', 'va'], EN_CURSO: ['En curso', 'in'], ESPERANDO: ['Espera respuesta', 'du'], COMPLETO: ['Lista para entregar', 'ok'] };
  var CORTAS = ['AFP Uno y Fonasa provisorios', 'Se actualizó el sueldo', 'Se cambió el centro'];
  var CAUSALES = ['159-1', '159-2', '159-4', '159-5', '159-6', '160-1', '160-3', '160-7', '161-1', '161-2'];
  // Qué hacer en cada caso: el manual y las reglas acordadas.
  var GUIA = [['No está en GDE y tengo sus datos', 'Ingresarla. En el paso 5, «Modo de Firma» va en «Solo asignar en sistema (Personal activo)».'],
    ['Faltan datos personales', 'Usar el relleno: nacimiento 09-09-1999, nacionalidad Chilena, estado civil Soltero, dirección PENDIENTE, email pendiente@gmail.com, teléfono 9999999.'],
    ['Falta la cuenta bancaria', 'Banco Estado, Cuenta Vista, RUT sin dígito verificador.'], ['Falta AFP o salud', 'Ingresarla con AFP Uno y Fonasa, y anotar que son provisorios.'],
    ['El cargo no aparece en GDE', 'Usar el más parecido y anotar cuál pusiste.'], ['Falta el sueldo o el cargo en el Excel', 'No ingresar. Marcar «Consultar».'],
    ['Está activa y el Excel trae finiquito', 'Revisar que la fecha sea posterior al inicio del contrato y finiquitar con esa fecha y causal.'], ['El finiquito es anterior al contrato activo', 'No finiquitar: puede ser de un contrato antiguo. Consultar.'],
    ['El Excel dice «Sin ingreso»', 'Marcarla «Sin ingreso» en GDE. Si ahí está activa, consultar antes de cambiarla.'], ['Está en otro centro', 'Si es el mismo contrato, consultar el traslado. Si son dos contratos, falta cerrar uno y cargar el otro.'],
    ['Está finiquitada y vuelve a trabajar', 'No crear otra ficha. Usar «Activar personal» y cargar el contrato nuevo.'], ['Aparece dos veces en el Excel', 'Son dos contratos. El más antiguo se finiquita por mutuo acuerdo (159-1) y el más reciente queda activo. Si falta la fecha de término, consultarla.'],
    ['GDE dice que el RUT ya existe', 'No cambiar ningún número. Buscar por nombre y consultar.'], ['El plazo venció y sigue activa', 'Consultar si se renovó o terminó. Es urgente: si sigue trabajando, el contrato puede pasar a indefinido.'],
    ['El sueldo no coincide', 'Usar el del Excel. Si es menor que el de GDE, consultar antes.'], ['Está en GDE y no en el Excel', 'No tocarla. Agregarla a la lista y consultar.'], ['Me equivoqué al guardar en GDE', 'Detenerse, no intentar arreglarlo y avisar de inmediato.']];

  function api(accion, d) { return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) { return { ok: false, message: (e && e.message) || 'No se pudo conectar.' }; }); }
  /** El documento donde se está marcando: la ventana sobre GDE, si está abierta. */
  function doc_() { return pip_ ? pip_.document : document; }
  function el_(id) { return doc_().getElementById(id); }
  function aviso(t, tipo) { var l = pip_ && pip_.document.querySelector('.en-fl-av'); if (l) { l.textContent = t; l.className = 'en-fl-av' + (tipo === 'error' ? ' en-mal' : ''); } if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
  var PASOS = { REVISOR: [['Abre tu encargo y pulsa «Ventana sobre GDE»', 'Queda una ventana chica encima de GDE con los datos del Excel. No necesitas abrir el Excel.'], ['Busca a la persona en GDE', 'Un clic en el RUT lo copia para pegarlo en el buscador.'], ['Compara y marca', 'Revisado si coincide; Ingresado, Corregido o Finiquitado según lo que hiciste en GDE. Al marcar pasa a la siguiente persona.'], ['¿Tienes una duda? Marca «Consultar» y sigue', 'No esperes: la respuesta llega a esa misma persona y te aparece al inicio.'], ['Agrega a quien está en GDE y no en el Excel', 'Queda como consulta por sí sola.'], ['Entrega', 'Cuando no queden pendientes ni dudas, pulsa «Entregar».']],
    SUPERVISOR: [['Sube los Excel del correo', 'SIGSO separa las empresas y cuenta a los trabajadores. Elige a quién va cada una.'], ['Responde las dudas', 'Lo que no sepas va en el «Documento para Administración», que se adjunta al correo.'], ['Sube el Word respondido', 'En «Dudas», «Subir respuestas»: cada respuesta llega a su persona.'], ['Comprueba y cierra', 'Cuando entregan una empresa, comparas una muestra con GDE y la cierras o la devuelves.'], ['Mira el reporte', 'Avance, tiempos y aciertos de cada persona. Se puede descargar.']] };
  function pasos() { return '<ol class="en-pasos">' + PASOS[sup() ? 'SUPERVISOR' : 'REVISOR'].map(function (x) { return '<li><b>' + x[0] + '</b><span>' + x[1] + '</span></li>'; }).join('') + '</ol>'; }
  function mal(r) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); }
  function sup() { return !!(p_ && p_.yo.rol === 'SUPERVISOR'); }
  var e_ = U.esc;
  function pl(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios || uno + 's'); }
  function f_(iso) { return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('-') : (iso || ''); }
  function dm(iso) { return iso ? f_(iso).slice(0, 5) : 'sin plazo'; }
  function hm(seg) { var m = Math.round((seg || 0) / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + ('0' + m % 60).slice(-2) + ' min'; }
  function d1(seg) { return seg === null ? '' : (seg / 60).toFixed(1).replace('.', ','); }
  function quien(em) { var x = ((p_ && p_.equipo) || []).filter(function (e) { return e.usuario_email === em; })[0]; return x ? x.nombre : em || ''; }
  function corto(em) { return String(quien(em)).split(' ')[0]; }
  function marcas(tipo) { return p_.cat.marcas[tipo || 'T']; }
  function marca(tipo, k) { return (marcas(tipo).filter(function (x) { return x[0] === k; })[0] || ['', 'Pendiente'])[1]; }
  function motivo(k) { return (p_.cat.motivos.filter(function (x) { return x[0] === k; })[0] || ['', 'Otra', '']); }
  function b(t, a, o) { o = o || {}; o.datos = Object.assign({ en: a }, o.datos || {}); o.texto = t; return U.boton(o); }
  function lk(t, a, d) { return '<button type="button" class="sx2-enlace" data-en="' + a + '"' + Object.keys(d || {}).map(function (k) { return ' data-' + k + '="' + e_(d[k]) + '"'; }).join('') + '>' + e_(t) + '</button>'; }
  function chip(t, a, val, on, n) { return U.chip({ texto: t, n: n, activo: on, datos: { en: a, v: val } }); }
  function mk(t, k) { return '<span class="en-mk en-k-' + k + '">' + e_(t) + '</span>'; }
  function nada(t, x, ic) { return U.card({ cuerpo: U.vacio({ icono: ic || 'check', titulo: t, texto: x || '' }) }); }

  /** Un cuadro por persona: el avance se ve de un vistazo. En la hoja, además, lleva a la fila. */
  function tira(s, o) {
    o = o || {};
    return '<span class="en-tira' + (o.g ? ' en-tira--g' : '') + '" role="img" aria-label="' + e_(o.txt || '') + '">' + s.split('').map(function (k, i) {
      var f = o.g && h_.filas[i]; return '<i class="en-' + (KL[k] || 'nada') + (f && f.fila_id === aq_ ? ' es-aqui' : '') + '"' + (f ? ' data-en="ir" data-id="' + f.fila_id + '" title="' + e_(f.nombre) + '"' : '') + '></i>';
    }).join('') + '</span>';
  }

  // --- Marco --------------------------------------------------------------------------------------------
  function cab(t, sub, acc) { return '<header class="sx2-cabecera"><div class="sx2-cabecera__txt"><h1>' + e_(t) + '</h1>' + (sub ? '<span class="en-sub">' + sub + '</span>' : '') + '</div><div class="sx2-cabecera__acciones">' + (acc || '') + '</div></header>'; }
  /** Preguntas distintas: la misma sobre varias personas de una empresa cuenta una vez. */
  function preguntas(l) { var m = {}; l.forEach(function (d) { m[d.encargo_id + '|' + d.pregunta.toLowerCase()] = 1; }); return Object.keys(m).length; }
  function nav() {
    if (!sup()) return '';
    var n = preguntas(p_.dudas.filter(function (d) { return d.estado === 'ABIERTA'; })), a = v_ === 'dud' || v_ === 'rep' ? v_ : v_ === 'eq' ? '' : 'ini';
    return '<nav class="en-nav">' + U.segmento([{ id: 'ini', texto: 'Empresas' }, { id: 'dud', texto: 'Dudas' + (n ? ' (' + n + ')' : '') }, { id: 'rep', texto: 'Reporte' }], a, 'js-en-nav') + lk('Equipo', 'v', { v: 'eq' }) + '</nav>';
  }
  function pintar(foco) {
    if (!raiz_ || !p_) return;
    var h = !p_.yo.rol || v_ === 'eq' ? vEquipo() : v_ === 'hoja' && h_ ? vHoja() : v_ === 'nue' && nue_ ? vNuevo() : v_ === 'dud' && sup() ? vDudas() : v_ === 'rep' && sup() ? vReporte() : sup() ? vSup() : vMio();
    var clave0 = ant_, clave = v_ + (h_ ? h_.encargo.encargo_id : ''); raiz_.classList.toggle('en--quieto', clave === ant_); ant_ = clave;
    var sc = clave0 === clave && raiz_.querySelector('.en-plan'), sx = sc ? sc.scrollLeft : 0, sy = sc ? sc.scrollTop : 0, pg = raiz_.closest('.sx2-pagina');
    if (pg) pg.classList.toggle('en-ancha', v_ === 'hoja');
    raiz_.innerHTML = (p_.yo.rol ? nav() : '') + h;
    U.animar(raiz_); medir(); sc = raiz_.querySelector('.en-plan'); if (sc) { sc.scrollLeft = sx; sc.scrollTop = sy; }
    if (pip_) pintarFlota();
    var x = foco && ((pip_ && pip_.document.querySelector(foco)) || raiz_.querySelector(foco)); if (x) { x.focus({ preventScroll: !pip_ }); if (x.setSelectionRange && /text|search/.test(x.type)) x.setSelectionRange(x.value.length, x.value.length); }
  }
  function montar(el, ctx) {
    raiz_ = el; ctx_ = ctx || {}; el.classList.add('en'); escuchar(el);
    if (!ctx_.entra) { el.innerHTML = vAvance(); U.animar(el); return; }
    if (p_) pintar(); else el.innerHTML = U.esqueleto('kpis', 3) + U.esqueleto('tabla', 6);
    cargar();
  }
  function cargar(foco) {
    var t = ++turno_, id = v_ === 'hoja' && h_ ? h_.encargo.encargo_id : '';
    return Promise.all([api('getEncargos'), id ? api('getEncargo', { encargo_id: id }) : null]).then(function (r) {
      if (t !== turno_ || !raiz_ || !raiz_.isConnected) return;
      if (!r[0] || !r[0].ok) { raiz_.innerHTML = cab('Encargos') + nada('No se pudo abrir', (r[0] && r[0].message) || 'Inténtalo de nuevo.', 'candado'); return; }
      p_ = r[0].data;
      if (id && !enCola_) { if (r[1] && r[1].ok) { h_ = r[1].data; if (mia() && !fila(aq_)) aq_ = primera(); } else { h_ = null; v_ = 'ini'; } }
      pintar(foco);
    });
  }
  function hacer(accion, d, msg) { return api(accion, d).then(function (r) { if (!r || !r.ok) { mal(r); return null; } if (msg) aviso(msg); return r.data; }); }

  // --- Quien no está en el equipo: solo el avance -------------------------------------------------------
  function vAvance() {
    var a = ctx_.avance || { empresas: [], total: 0, cerradas: 0 };
    return cab('Encargos', 'Avance por empresa. Los datos de las personas los ve solo el equipo.') + (a.total ? U.card({ sinRelleno: true, titulo: a.cerradas + ' de ' + a.total + ' empresas cerradas', cuerpo: a.empresas.map(function (e) {
      return '<div class="en-fila en-fila--fija"><b>' + e_(e.nombre) + '</b>' + U.barra(e.pct) + '<span class="en-num">' + e.pct + ' %</span><span>' + mk.apply(null, EST[e.estado]) + '</span></div>';
    }).join('') }) : nada('Todavía no hay empresas', '', 'empresa'));
  }

  // --- Listas de encargos ---------------------------------------------------------------------------------
  function fEnc(e) {
    return '<button type="button" class="en-fila" data-en="abrir" data-id="' + e.encargo_id + '"><span><b>' + e_(e.nombre) + '</b><span class="en-t2">' + (sup() ? e_(e.responsable_email ? corto(e.responsable_email) : 'Sin asignar') + ' · ' : '') + 'plazo ' + dm(e.plazo) + '</span></span>' + tira(e.tira, { txt: e.marcados + ' de ' + e.total + ' marcados' }) +
      '<span class="en-num">' + e.marcados + ' de ' + e.total + '<span class="en-t2">' + (e.seg ? hm(e.seg) : e.marcados ? '' : 'sin empezar') + '</span></span><span>' + mk.apply(null, EST[e.estado]) + (e.atrasado ? ' ' + mk('Atrasada', 're') : '') + '</span></button>';
  }
  var ORDEN = { DEVUELTO: 0, EN_CURSO: 1, COMPLETO: 1, SIN_EMPEZAR: 2, ESPERANDO: 3 };
  function mios() { return p_.encargos.filter(function (e) { return e.responsable_email === p_.yo.email && !e.entregado_en && !e.cerrado_en; }).sort(function (x, y) { return ORDEN[x.estado] - ORDEN[y.estado] || (y.respondidas > 0) - (x.respondidas > 0) || (x.plazo || '9').localeCompare(y.plazo || '9'); }); }
  /** Días hábiles que quedan hasta el plazo, contando hoy. */
  function dias(p) { var d = new Date(p_.hoy + 'T12:00:00Z'), f = new Date((p || p_.hoy) + 'T12:00:00Z'), n = 0; while (d <= f && n < 60) { if ([0, 6].indexOf(d.getUTCDay()) === -1) n += 1; d.setUTCDate(d.getUTCDate() + 1); } return Math.max(1, n); }
  /** Cuántas filas hay que marcar hoy para llegar a cada plazo, y cuántas van. */
  function ritmo(l) {
    var hoy = 0, meta = 0, pend = 0; l.forEach(function (e) { var h = p_.hoy_en[e.encargo_id] || 0; hoy += h; if (e.entregado_en || e.cerrado_en) { meta += h; return; } pend += e.pendientes; meta += e.pendientes ? (e.pendientes + h) / dias(e.plazo) : h; });
    return { hoy: hoy, meta: Math.max(Math.ceil(meta - .001), 0), pend: pend, falta: Math.max(0, Math.min(pend, Math.ceil(meta - .001) - hoy)) };
  }
  var PILA = [['R', 'Revisado'], ['I', 'Ingresado'], ['C', 'Corregido'], ['F', 'Finiquitado'], ['D', 'Consultar'], ['X', 'Por corregir'], ['-', 'Pendiente']];
  /** Todas las filas en una barra, repartidas por marca. */
  function pila(l) {
    var t = 0, n = {}; l.forEach(function (e) { t += e.total; Object.keys(e.n).forEach(function (k) { n[k] = (n[k] || 0) + e.n[k]; }); });
    var s = PILA.filter(function (x) { return n[x[0]]; });
    return '<span class="en-pila" role="img" aria-label="' + e_(s.map(function (x) { return x[1] + ' ' + n[x[0]]; }).join(', ')) + '">' + s.map(function (x) { return '<i class="en-' + (KL[x[0]] || 'nada') + '" style="flex-grow:' + n[x[0]] + '" title="' + x[1] + ': ' + n[x[0]] + ' de ' + t + ' (' + Math.round(n[x[0]] * 100 / t) + ' %)"></i>'; }).join('') + '</span>';
  }
  function leyenda(l) { return '<div class="en-ley">' + PILA.filter(function (x) { return l.some(function (e) { return e.n[x[0]]; }); }).map(function (x) { return '<span><i class="en-' + (KL[x[0]] || 'nada') + '"></i>' + x[1] + '</span>'; }).join('') + '</div>'; }
  /** Resueltas: con marca y sin nada que esperar ni corregir. */
  function listas(l) { var t = 0, n = 0; l.forEach(function (e) { t += e.total; n += e.total - (e.n['-'] || 0) - (e.n.D || 0) - (e.n.X || 0); }); return { t: t, n: n, pct: t ? Math.floor(n * 100 / t) : 0 }; }
  function vHoy(act, ce) {
    var r = ritmo(p_.encargos.filter(function (e) { return e.responsable_email === p_.yo.email; })), esp = act.reduce(function (n, e) { return n + e.dudas; }, 0), at = act.filter(function (e) { return e.atrasado && e.pendientes; }).length;
    return '<section class="sx2-card en-hoy"><h2 class="en-h2">Hoy</h2><p class="en-hoy__n"><b>' + r.hoy + '</b>' + (r.meta ? ' de ' + r.meta : '') + ' marcados</p>' + U.barra(r.meta ? Math.min(100, r.hoy * 100 / r.meta) : 0, r.falta ? '' : 'ok', true) +
      '<p>' + (!act.length ? 'Entregaste todo.' : !r.pend ? 'No te quedan filas por marcar.' : r.falta ? 'Te ' + (r.falta === 1 ? 'falta 1' : 'faltan ' + r.falta) + ' hoy para llegar ' + (at ? 'al día: hay ' + pl(at, 'plazo vencido', 'plazos vencidos') + '.' : 'a los plazos.') : 'Vas al día con los plazos.') + '</p>' +
      '<dl><div><dt>Pendientes</dt><dd>' + r.pend + '</dd></div><div><dt>Esperan respuesta</dt><dd>' + esp + '</dd></div><div><dt>Entregados</dt><dd>' + ce.length + '</dd></div></dl></section>';
  }
  /** Lo que la supervisión tiene que hacer ahora, en orden, con el botón que lleva a hacerlo. */
  function vParaHoy() {
    var E = p_.encargos, uni = preguntas, nom = function (l) { return l.slice(0, 3).map(function (e) { return e.nombre; }).join(', ') + (l.length > 3 ? ' y ' + (l.length - 3) + ' más' : ''); };
    var ab = p_.dudas.filter(function (d) { return d.estado === 'ABIERTA'; }), co = p_.dudas.filter(function (d) { return d.estado === 'CONSULTADA'; }), re = E.filter(function (e) { return e.estado === 'POR_REVISAR'; }), at = E.filter(function (e) { return e.atrasado; }), sa = E.filter(function (e) { return e.estado === 'SIN_ASIGNAR'; }), de = ab.map(function (d) { return corto(d.de); }).filter(function (x, i, l) { return x && l.indexOf(x) === i; });
    var L = [[ab.length, 'du', pl(uni(ab), 'duda por responder', 'dudas por responder'), 'De ' + de.join(' y ') + ', sobre ' + pl(ab.length, 'persona') + '.', b('Responder', 'v', { sm: true, datos: { v: 'dud' } })],
      [re.length, 'co', pl(re.length, 'empresa por comprobar', 'empresas por comprobar'), nom(re), b('Comprobar', 'abrir', { sm: true, datos: { id: (re[0] || {}).encargo_id } })],
      [at.length, 're', pl(at.length, 'plazo vencido', 'plazos vencidos'), nom(at), b('Ver', 'fe', { sm: true, datos: { v: 'atr' } })],
      [sa.length, 're', pl(sa.length, 'empresa sin asignar', 'empresas sin asignar'), nom(sa), b('Asignar', 'abrir', { sm: true, datos: { id: (sa[0] || {}).encargo_id } })],
      [co.length, 'va', pl(uni(co), 'pregunta espera', 'preguntas esperan') + ' a Administración', 'Cuando vuelva el Word, súbelo respondido.', b('Subir respuestas', 'v', { sm: true, datos: { v: 'dud' } })]].filter(function (x) { return x[0]; });
    return U.card({ titulo: 'Qué te toca ahora', cuerpo: L.length ? '<ul class="en-toca">' + L.map(function (x) { return '<li class="en-l-' + x[1] + '"><span><b>' + x[2] + '</b><span class="en-t2">' + e_(x[3]) + '</span></span>' + x[4] + '</li>'; }).join('') + '</ul>' : U.vacio({ icono: 'check', titulo: 'No tienes nada pendiente', texto: 'Cuando pregunten o entreguen una empresa, aparece aquí.' }) });
  }
  function vEquipoHoy() {
    var G = avances().gente.filter(function (g) { return g.em; }); if (!G.length) return '';
    return U.card({ titulo: 'Cómo va el equipo', cuerpo: '<div class="en-gente">' + G.map(function (g) {
      var r = ritmo(g.l), li = listas(g.l), at = g.l.filter(function (e) { return e.atrasado; }).length;
      return '<div><div class="en-sp"><b>' + e_(g.nombre) + '</b>' + (at ? mk(pl(at, 'atrasada'), 're') : !r.pend ? mk('Sin pendientes', 'ok') : r.falta ? mk((r.falta === 1 ? 'Falta 1' : 'Faltan ' + r.falta) + ' hoy', 'du') : mk('Al día', 'ok')) + '</div>' + pila(g.l) + '<span class="en-t2 en-num">' + li.n + ' de ' + li.t + ' listas · ' + r.hoy + ' marcadas hoy · ' + pl(g.l.length, 'empresa') + '</span></div>';
    }).join('') + '</div>' + leyenda(p_.encargos) });
  }
  function destacado(s) {
    var t = s.estado === 'DEVUELTO' ? 'Hay algo que corregir' : s.respondidas ? (s.respondidas === 1 ? 'Ya respondieron tu duda' : 'Te respondieron ' + s.respondidas + ' dudas') : s.estado === 'COMPLETO' ? 'Está completa: entrégala' : 'Sigue con';
    return '<section class="en-sig"><div class="en-sp"><div><p>' + t + '</p><h2>' + e_(s.nombre) + '</h2></div>' + b(s.marcados ? 'Continuar' : 'Empezar', 'abrir', { datos: { id: s.encargo_id }, variante: 'primario' }) + '</div>' + tira(s.tira, { txt: s.marcados + ' de ' + s.total + ' marcados' }) + '<p class="en-num">' + s.marcados + ' de ' + s.total + ' marcados · plazo ' + dm(s.plazo) + (s.atrasado ? ' (atrasada)' : '') + '</p></section>';
  }
  function vMio() {
    var act = mios(), s = act.filter(function (e) { return e.estado !== 'ESPERANDO'; })[0], ot = act.filter(function (e) { return e !== s; }), ce = p_.encargos.filter(function (e) { return e.entregado_en || e.cerrado_en; }).sort(function (x, y) { return (y.entregado_en || '').localeCompare(x.entregado_en || ''); }), m = p_.mio;
    return cab('Hola, ' + String(p_.yo.nombre).split(' ')[0], act.length ? 'Tienes ' + pl(act.length, 'encargo') + ' por terminar.' : 'No tienes encargos pendientes.', lk('Cómo se trabaja', 'pasos')) + '<div class="en-ini">' + (s ? destacado(s) : '') + vHoy(act, ce) + '</div>' + (!m.hoy && !ce.length && act.length ? U.card({ titulo: 'Cómo se trabaja', cuerpo: pasos() }) : '') +
      (ot.length ? '<section><h2 class="en-h2">' + (s ? 'Después' : 'Esperando respuesta') + '</h2><div class="en-caja">' + ot.map(fEnc).join('') + '</div></section>' : '') +
      (ce.length ? '<section><h2 class="en-h2">Entregados</h2><div class="en-caja">' + ce.map(fEnc).join('') + '</div></section>' : '');
  }
  function vSup() {
    var T = p_.encargos.filter(function (e) { return e.tipo === 'T'; }), ce = T.filter(function (e) { return e.cerrado_en; }).length, meta = Math.max(p_.meta, T.length), mia = mios()[0];
    var acc = b('Entregar Excel', 'nuevo', { variante: 'primario', icono: 'subir' });
    if (!p_.encargos.length) return cab('Encargos', 'Reparte los Excel y sigue el avance desde aquí.', acc) + traer() + (p_.equipo.length < 2 ? nada('Falta el equipo', 'Agrega a quienes van a revisar en «Equipo». Después entrega el primer Excel.', 'equipo') : nada('Todavía no hay encargos', 'Suelta los Excel del correo, elige a quién va cada uno y entrega.', 'subir'));
    var o = { CERRADO: 0, POR_REVISAR: 1, SIN_EMPEZAR: 3, SIN_ASIGNAR: 3 }, g = T.map(function (e) { return { n: e.nombre, k: o[e.estado] === undefined ? 2 : o[e.estado] }; }).sort(function (x, y) { return x.k - y.k; }), cl = ['ok', 'co', 'in', 'fi'], cu = '';
    for (var i = 0; i < Math.min(meta, 400); i++) cu += '<i class="en-' + (g[i] ? cl[g[i].k] : 'nada') + '" title="' + e_(g[i] ? g[i].n : 'Falta el Excel') + '"></i>';
    var es = p_.encargos.filter(function (e) { return (!fp_ || e.responsable_email === fp_) && (!fe_ || (fe_ === 'act' ? !e.cerrado_en : fe_ === 'rev' ? e.estado === 'POR_REVISAR' : fe_ === 'atr' ? e.atrasado : !!e.cerrado_en)) && (!bus_ || e.nombre.toLowerCase().indexOf(bus_.toLowerCase()) !== -1); })
      .sort(function (x, y) { return (!!x.cerrado_en) - (!!y.cerrado_en) || (y.estado === 'POR_REVISAR') - (x.estado === 'POR_REVISAR') || (x.plazo || '9').localeCompare(y.plazo || '9'); });
    return cab(ce + ' de ' + meta + ' empresas cerradas', T.length + ' con Excel recibido. ' + (meta > T.length ? 'Faltan los Excel de ' + (meta - T.length) + '. ' : '') + lk('Cambiar el total', 'meta') + ' · ' + lk('Cómo funciona', 'pasos'), acc) + traer() +
      '<div><span class="en-tira en-tira--m" role="img" aria-label="' + ce + ' cerradas de ' + meta + '">' + cu + '</span><div class="en-ley">' + [['ok', 'Cerrada'], ['co', 'Por revisar'], ['in', 'En curso'], ['fi', 'Sin empezar'], ['nada', 'Falta el Excel']].map(function (x) { return '<span><i class="en-' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div></div>' + (mia ? destacado(mia) : '') +
      '<div class="en-dos">' + vParaHoy() + vEquipoHoy() + '</div>' +
      '<section><div class="en-sp en-filtros"><div class="sx2-chips">' + [['', 'Todas'], ['act', 'Abiertas'], ['rev', 'Por revisar'], ['atr', 'Atrasadas'], ['cer', 'Cerradas']].map(function (x) { return chip(x[1], 'fe', x[0], fe_ === x[0]); }).join('') + '</div><div class="en-fx"><select class="sx2-input" data-ec="fp" aria-label="Persona"><option value="">Todo el equipo</option>' + ops(fp_) + '</select>' + buscar('Buscar empresa') + '</div></div><div class="en-caja">' + (es.map(fEnc).join('') || '<p class="en-pad en-t2">No hay encargos con ese filtro.</p>') + '</div></section>';
  }
  function traer() { return p_.anterior ? '<div class="en-avi en-k-in"><span><b>Hay ' + pl(p_.anterior, 'empresa') + ' en el control anterior.</b> Puedes traerlas con lo que ya se revisó.</span>' + b('Traerlas', 'traer', {}) + '</div>' : ''; }
  function ops(sel, vacio) { return (vacio ? '<option value="">' + vacio + '</option>' : '') + p_.equipo.map(function (x) { return '<option value="' + e_(x.usuario_email) + '"' + (x.usuario_email === sel ? ' selected' : '') + '>' + e_(x.nombre) + '</option>'; }).join(''); }
  function buscar(ph) { return '<input type="search" class="sx2-input en-bus" data-ei="bus" placeholder="' + ph + '" aria-label="' + ph + '" value="' + e_(bus_) + '">'; }

  // --- La hoja -----------------------------------------------------------------------------------------------
  function fila(id) { return h_.filas.filter(function (f) { return f.fila_id === id; })[0]; }
  function mia() { var e = h_.encargo; return e.responsable_email === p_.yo.email && !e.entregado_en && !e.cerrado_en; }
  function enControl() { return sup() && h_.encargo.estado === 'POR_REVISAR'; }
  /** La supervisión mira la empresa de otra persona: ve los datos sobre GDE, sin marcar. */
  function consulta() { return sup() && h_.encargo.tipo !== 'L' && !mia() && !enControl(); }
  function urgencia(f) { return f.corregir ? 0 : f.respondida ? 1 : 2; }
  function visibles() {
    var m = h_.encargo.muestra, q = bus_.toLowerCase(), l = h_.filas.filter(function (f) {
      return (fl_ === 'mu' ? m.indexOf(f.fila_id) !== -1 : fl_ === 'pen' ? f.pendiente || f.fila_id === aq_ : fl_ === 'nt' ? conAviso(f) : fl_ ? f.marca === fl_ : true) && (!q || (f.nombre + ' ' + (f.datos.rut || '') + '-' + (f.datos.dv || '')).toLowerCase().indexOf(q) !== -1); });
    return fl_ === 'pen' ? l.sort(function (x, y) { return urgencia(x) - urgencia(y) || x.orden - y.orden; }) : l;
  }
  function urgentes(f) { return (f.alertas || []).filter(function (a) { return a.n === 'C'; }); }
  function conAviso(f) { return !!f.nota || urgentes(f).length > 0; }
  /** Lo que SIGSO vio en la fila. En las ya marcadas no se repite, salvo que se filtren los avisos. */
  function alertas(f, todas) {
    if (!f.pendiente && !todas && fl_ !== 'nt') return '';
    return (f.alertas || []).filter(function (a) { return todas || a.n !== 'I'; }).sort(function (x, y) { return 'CHI'.indexOf(x.n) - 'CHI'.indexOf(y.n); }).map(function (a) { return '<span class="en-al en-al-' + a.n + '">' + (a.n === 'C' ? '<b>Consultar.</b> ' : '') + e_(a.t) + '</span>'; }).join('');
  }
  function porAviso(f) { return urgentes(f).map(function (a) { return a.q; }).filter(Boolean).join(' '); }
  function primera() { var l = h_.filas.filter(function (f) { return f.pendiente; }).sort(function (x, y) { return urgencia(x) - urgencia(y) || x.orden - y.orden; }); return l[0] ? l[0].fila_id : null; }
  function porMirar() { return h_.filas.filter(function (f) { return h_.encargo.muestra.indexOf(f.fila_id) !== -1 && !f.control; }); }
  function vHoja() {
    var e = h_.encargo, L = e.tipo === 'L', pu = mia(), ct = enControl(), pend = h_.filas.filter(function (f) { return f.pendiente; }).length, n = {}, res = h_.filas.filter(function (f) { return f.respondida; }).length, dud = h_.filas.filter(function (f) { return f.marca === 'D' && !f.respondida; }).length;
    h_.filas.forEach(function (f) { var k = f.marca || '-'; n[k] = (n[k] || 0) + 1; });
    if (fl_ === 'pen' && !pend) fl_ = ''; if (fl_ === 'mu' && !ct) fl_ = '';
    var igual = pu && !L ? h_.filas.filter(function (f) { return !f.marca && f.gde && f.gde.basta; }).length : 0, av = '';
    if (pu && !pend) av = dud ? franja('du', 'Terminaste. Solo ' + (dud === 1 ? 'falta la respuesta de 1 duda' : 'faltan las respuestas de ' + dud + ' dudas') + '.', '', b('Ir al siguiente encargo', 'sig', {})) : franja('ok', L ? 'La lista está completa.' : 'Todos los trabajadores están listos.', '', b('Entregar', 'entregar', { variante: 'primario' }));
    if (ct) { var q = porMirar().length, ma = h_.filas.filter(function (f) { return /^MAL/.test(f.control); }).length; av = q ? franja('in', 'Compara ' + pl(q, 'fila') + (L ? '' : ' con GDE') + ' antes de cerrar.', 'SIGSO las eligió al azar.', '') : ma ? franja('re', pl(ma, 'error', 'errores') + ' en la muestra.', '', b('Devolver para corregir', 'dec', { variante: 'primario', datos: { v: 'DEVOLVER' } })) : franja('ok', 'La muestra está bien.', '', b('Cerrar', 'dec', { variante: 'primario', datos: { v: 'CERRAR' } })); }
    if (pu) (h_.centros || []).forEach(function (c) { av += franja('du', '¿«' + c.excel + '» es «' + c.gde + '» en GDE?', 'Está distinto en ' + c.n + ' filas.', b('Sí, es la misma obra', 'obra', { datos: { x: c.excel, y: c.gde } })); });
    if (igual) av += franja('ok', igual === 1 ? '1 trabajador coincide con GDE en todo.' : igual + ' trabajadores coinciden con GDE en todo.', '', b(igual === 1 ? 'Marcarlo como revisado' : 'Marcar ' + igual + ' como revisados', 'lote', {}));
    var fs = visibles(), cs = columnas(), nn = h_.filas.filter(conAviso).length, ap = e.apuntes || [];
    if (sup() && !alDia(e) && !e.cerrado_en) av += franja('in', 'Esta empresa se cargó antes de guardar todas las columnas.', 'Vuelve a subir su Excel y se completan; lo marcado no cambia.', b('Subir el Excel', 'nuevo', {}));
    return '<div class="en-tope">' + U.boton({ icono: 'izquierda', soloIcono: true, sm: true, variante: 'fantasma', titulo: sup() ? 'Volver a Empresas' : 'Volver a mis encargos', datos: { en: 'v', v: 'ini' } }) + cab(e.nombre, (sup() ? e_(corto(e.responsable_email) || 'Sin asignar') + ' · ' : '') + 'plazo ' + dm(e.plazo) + ' · ' + hm(e.seg) + ' de trabajo',
      (pu || (ct && !L) || consulta() ? b(pip_ ? 'Cerrar la ventana chica' : 'Ventana sobre GDE', 'flota', { variante: pip_ ? 'secundario' : 'primario', clase: 'en-solo-pc' }) : '') + (pu && !L ? '<label class="sx2-boton sx2-boton--secundario en-arch">' + U.ico('subir', 16) + (e.cruce_en ? 'Actualizar listado de GDE' : 'Subir listado de GDE') + '<input type="file" accept=".xlsx,.xls,.csv,.txt" data-ec="gde"></label>' : '') + (sup() && !e.cerrado_en && (h_.filas.some(function (f) { return f.fuera && !L; }) || dud) ? b('Documento de consultas', 'doc', { datos: { id: e.encargo_id } }) : '') + (sup() && !e.cerrado_en ? b('Editar', 'editar', { icono: 'editar' }) : '') + (sup() && e.cerrado_en ? b('Reabrir', 'dec', { datos: { v: 'REABRIR' } }) : '') + b('Descargar', 'bajar', { icono: 'descargar' })) + '</div>' +
      '<div class="en-tira-c">' + tira(h_.filas.map(function (f) { return f.corregir ? 'X' : f.marca || '-'; }).join(''), { g: 1, txt: (h_.filas.length - (n['-'] || 0)) + ' de ' + h_.filas.length + ' marcados' }) + '</div>' + av + (e.cerrado_en ? vActa(e, n) : '') +
      '<section><div class="en-sp en-filtros"><div class="sx2-chips">' + (ct ? chip('Muestra', 'fl', 'mu', fl_ === 'mu', e.muestra.length) : '') + (pend ? chip('Pendientes', 'fl', 'pen', fl_ === 'pen', pend) : '') + chip('Todos', 'fl', '', fl_ === '', h_.filas.length) + marcas(e.tipo).filter(function (x) { return n[x[0]]; }).map(function (x) { return chip(x[1], 'fl', x[0], fl_ === x[0], n[x[0]]); }).join('') + (nn ? chip('Con aviso', 'fl', 'nt', fl_ === 'nt', nn) : '') + (res ? mk(pl(res, 'respuesta nueva', 'respuestas nuevas'), 'in') : '') + '</div><div class="en-fx">' + lk('Qué hago si…', 'guia') + (pu ? lk(L ? 'Agregar un ítem' : 'Agregar persona', 'mas') : '') + buscar(L ? 'Buscar' : 'Buscar nombre o RUT') + '</div></div>' + (ap.length ? '<details class="en-avisos en-apuntes"><summary>' + pl(ap.length, 'nota', 'notas') + ' del Excel</summary><ul class="en-lis">' + ap.map(function (t) { return '<li>' + e_(t) + '</li>'; }).join('') + '</ul></details>' : '') +
      '<div class="en-caja en-plan" tabindex="0" role="region" aria-label="Planilla de ' + e_(e.nombre) + '"><table class="en-hoja"><thead><tr><th class="en-c1">Marca</th><th class="en-c2">' + (L ? 'Ítem' : 'Trabajador') + '</th><th>Observación</th>' + cs.map(function (c) { return '<th>' + e_(c.t) + '</th>'; }).join('') + '</tr></thead><tbody>' + (fs.map(function (f) { return rFila(f, L, pu, ct, cs); }).join('') || '<tr><td colspan="' + (cs.length + 3) + '" class="en-t2">Nada con ese filtro.</td></tr>') + '</tbody></table></div>' +
      (pu ? '<p class="en-t2 en-tec">Un clic en un dato de la fila elegida lo copia. Teclas: 1 a ' + marcas(e.tipo).length + ' marcan, ↑ y ↓ cambian de fila. Todo se guarda solo.</p>' : '') + '</section>';
  }
  function franja(k, t, x, btn) { return '<div class="en-avi en-k-' + k + '"><span><b>' + e_(t) + '</b> ' + e_(x) + '</span>' + btn + '</div>'; }
  var DIF = { rut: 'nombre', nombre: 'nombre', estado: 'fq', finiquito: 'fq', causal: 'fq', plazo: 'fq', fecha: 'con', centro: 'cc', cargo: 'car', sueldo: 'su' };
  function alDia(e) { return e.tipo === 'L' || e.columnas.some(function (c) { return c && c.k !== undefined; }); }
  /** Las mismas columnas del Excel, en su orden y con sus títulos, también las vacías. Los encargos antiguos solo guardaron algunas. */
  function columnas() {
    if (h_.encargo.tipo === 'L') return [{ k: 'det', t: 'Detalle' }];
    if (alDia(h_.encargo)) return h_.encargo.columnas.map(function (c) { return c.k ? { k: c.k, t: c.t } : { m: c.t, t: c.t }; });
    var e = h_.encargo, fijas = ['cc', 'con', 'fq'], ya = {};
    var l = [['cc', 'Centro de costo'], ['car', 'Cargo'], ['con', 'Contrato'], ['fin', 'Fin de plazo'], ['fq', 'Término'], ['cau', 'Causal'], ['su', 'Sueldo'], ['nac', 'Nacimiento'], ['afp', 'AFP'], ['sal', 'Salud']].filter(function (c) { return fijas.indexOf(c[0]) !== -1 || e.columnas.indexOf(c[0]) !== -1 || h_.filas.some(function (f) { return f.datos[c[0]]; }); }).map(function (c) { return { k: c[0], t: c[1] }; });
    e.columnas.forEach(function (t) { if (['nac', 'afp', 'sal'].indexOf(t) === -1) { ya[t] = 1; l.push({ m: t, t: t }); } });
    h_.filas.forEach(function (f) { (f.datos.mas || []).forEach(function (x) { if (!ya[x[0]]) { ya[x[0]] = 1; l.push({ m: x[0], t: x[0] }); } }); });
    return l;
  }
  /** Lo que se lee y lo que se copia de una celda. */
  function valor(f, c) {
    var p = f.datos, v = c.m ? ((p.mas || []).filter(function (x) { return x[0] === c.m; })[0] || ['', ''])[1] : p[c.k] || '';
    if (c.k === 'n' && p.nom !== undefined) return p.nom;
    if (c.k === 'su') return Number(v) ? '$' + Number(v).toLocaleString('es-CL') : '';
    if (c.k === 'fq') return f_(v || p.estado || (f.fuera || alDia(h_.encargo) ? '' : 'Activo'));
    return c.m ? v : f_(v);
  }
  function falta(f, c) { return !f.fuera && ['nac', 'afp', 'sal', 'car', 'su'].indexOf(c.k) !== -1; }
  function difs(f, c) { return !f.gde || c.m ? '' : f.gde.dif.filter(function (d) { return DIF[d.id] === c.k; }).map(function (d) { return '<span class="en-dif">GDE: ' + e_(d.id === 'sueldo' && Number(d.gde) ? '$' + Number(d.gde).toLocaleString('es-CL') : f_(d.gde) || 'vacío') + '</span>'; }).join(''); }
  function rutDe(f) { return f.datos.rut ? f.datos.rut + '-' + f.datos.dv : ''; }
  function etiquetas(f, L) { var g = f.gde; return difs(f, { k: 'nombre' }) + (f.fuera && !L ? mk('No está en el Excel', 'va') : '') + (g && g.r === 'NO_ESTA' ? mk('No está en GDE', 'du') : g && g.r === 'FALTA_CONTRATO' ? mk('Este contrato no está en GDE', 'du') : ''); }
  function dicho(f, ct) {
    return (f.corregir ? '<span class="en-mal">Corregir: ' + e_(f.corregir) + '</span>' + (f.obs ? '<br>' + e_(f.obs) : '') : f.duda && f.marca === 'D' ? e_(f.duda.texto) + (f.duda.respuesta ? '<br><b>Respuesta: ' + e_(f.duda.respuesta) + '</b>' : '<span class="en-t2">' + (f.duda.estado === 'CONSULTADA' ? 'Consultada a Administración' : 'La tiene la supervisión') + '</span>') : (ct && f.pedido ? '<span class="en-t2">Pediste corregir: ' + e_(f.pedido) + '</span>' : '') + e_(f.obs)) +
      (f.duda && f.marca !== 'D' && f.duda.respuesta ? '<span class="en-cn">Se consultó y respondieron: ' + e_(f.duda.respuesta) + '</span>' : '') + (f.nota ? '<span class="en-cn"><b>Nota:</b> ' + e_(f.nota) + '</span>' : '');
  }
  function etMarca(f) { return f.respondida ? mk('Respondida', 'in') : f.marca ? mk(marca(h_.encargo.tipo, f.marca), KL[f.marca]) : '<span class="en-t2">Pendiente</span>'; }
  function rFila(f, L, pu, ct, cs) {
    var a = f.fila_id === aq_, r = rutDe(f), nc = cs.length + 3;
    var h = '<tr class="en-f en-f-' + (f.corregir ? 're' : KL[f.marca] || 'no') + (a ? ' es-aqui' : '') + '" data-en="fila" data-id="' + f.fila_id + '"><td class="en-c1">' + etMarca(f) + (f.control ? ' ' + mk(f.control === 'BIEN' ? 'Comprobada' : 'Con error', f.control === 'BIEN' ? 'ok' : 're') : '') + '</td><td class="en-c2"><b>' + e_(f.nombre) + '</b>' + (r ? '<button type="button" class="en-rut" data-en="rut" data-v="' + e_(r) + '" title="Copiar RUT">' + e_(r) + '</button>' : '') + etiquetas(f, L) + '</td><td class="en-ob"><div>' + dicho(f, ct) + alertas(f, a) + '</div></td>' +
      cs.map(function (c) { var v = valor(f, c), d = difs(f, c); return '<td class="en-num' + (c.m || ['nac', 'afp', 'sal', 'rut', 'dv', 'a1', 'a2', 'n'].indexOf(c.k) !== -1 ? ' en-x' : '') + '" data-l="' + e_(c.t) + '"' + (v ? ' data-en="cel" data-id="' + f.fila_id + '" data-v="' + e_(v) + '" title="' + (a ? 'Copiar' : '') + '"' : '') + '>' + (v ? e_(v) : falta(f, c) ? '<span class="en-dif">Falta</span>' : '') + d + '</td>'; }).join('') + '</tr>';
    if (!a || (!pu && !ct)) return h;
    var den = pip_ ? '<p class="en-t2">Estás marcando en la ventana chica.</p>' : ct ? panelCt() : panel(f, L);
    return h + '<tr class="en-acc"><td colspan="' + nc + '"><div class="en-pega">' + den + '</div></td></tr>';
  }
  function panelCt() { return '<div class="en-marcas"><button type="button" class="en-b-ok" data-en="bien">Está bien</button><button type="button" class="en-b-re" data-en="modo" data-v="MAL">Tiene un error</button></div>' + (modo_ === 'MAL' ? '<div class="en-sub2">' + U.campo('¿Qué hay que corregir?', '<input class="sx2-input" id="en-tx" maxlength="1000" placeholder="Por ejemplo: el sueldo quedó con el valor antiguo">') + '<div>' + b('Guardar', 'error', { variante: 'primario' }) + '</div></div>' : ''); }
  /** Marcar, preguntar y anotar. El mismo panel en la planilla y en la ventana chica. */
  function panel(f, L) {
    var g = f.gde, p = f.datos, on = modo_ || (f.pendiente ? '' : f.marca);
    return (g && g.regla && !f.marca ? '<p class="en-pista">' + e_(g.regla) + '</p>' : '') + '<div class="en-marcas">' + marcas(h_.encargo.tipo).map(function (x, i) { return '<button type="button" class="en-b-' + KL[x[0]] + (on === x[0] ? ' es-on' : '') + '" data-en="m" data-v="' + x[0] + '"><kbd>' + (i + 1) + '</kbd>' + x[1] + '</button>'; }).join('') + '</div>' +
      (modo_ === 'D' ? cDuda(f, L) : modo_ === 'F' ? '<div class="en-sub2"><b>El Excel no trae el término completo. ¿Con qué fecha y causal quedó en GDE?</b><div class="en-fx en-fx--f">' + U.campo('Fecha', '<input class="sx2-input" type="date" id="en-ff" value="' + e_(/^\d{4}-/.test(p.fq || '') ? p.fq : '') + '">') + U.campo('Causal', '<select class="sx2-input" id="en-fc"><option value="">Elegir</option>' + CAUSALES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>') + b('Guardar', 'fin', { variante: 'primario' }) + '</div></div>' :
        f.marca === 'D' && !f.respondida ? '' : '<div class="en-fx en-nota"><input class="sx2-input" id="en-ob" data-ei="ob" maxlength="1000" value="' + e_(f.obs) + '" placeholder="Observación (opcional)" aria-label="Observación">' + (L ? '' : CORTAS.map(function (t) { return '<button type="button" class="sx2-chip" data-en="ob" data-v="' + e_(t) + '">' + e_(t) + '</button>'; }).join('')) + '</div>');
  }

  // --- La ventana chica, encima de GDE ------------------------------------------------------------------------------
  /** Quien revisa tiene una sola pantalla: aquí van los datos de la persona, listos para copiar, y las marcas. */
  function abrirFlota() {
    if (consulta() && !fila(aq_)) aq_ = (visibles()[0] || {}).fila_id || null;
    var P = window.documentPictureInPicture, o = { width: 400, height: 680 };
    Promise.resolve(P ? P.requestWindow(o) : window.open('', 'sigso-encargos', 'popup,width=400,height=680')).then(function (w) {
      if (!w) return aviso('El navegador bloqueó la ventana. Permite las ventanas emergentes de SIGSO.', 'error');
      var d = w.document, r = document.documentElement; d.head.innerHTML = '<meta charset="utf-8"><title>Encargos</title>'; d.documentElement.lang = 'es';
      [].forEach.call(r.attributes, function (x) { if (/^(class|data-)/.test(x.name)) d.documentElement.setAttribute(x.name, x.value); });
      [].forEach.call(document.querySelectorAll('link[rel=stylesheet], style'), function (x) { var y; if (x.href) { y = d.createElement('link'); y.rel = 'stylesheet'; y.href = x.href; } else { y = d.createElement('style'); y.textContent = x.textContent; } d.head.appendChild(y); });
      d.body.innerHTML = '<div class="sx2 en en-flota"></div>'; pip_ = w; escuchar(d.body.firstChild); d.addEventListener('keydown', teclas);
      w.addEventListener('pagehide', function () { if (pip_ !== w) return; pip_ = null; if (raiz_ && raiz_.isConnected && v_ === 'hoja') pintar(); });
      pintar();
    }, function () { aviso('No se pudo abrir la ventana.', 'error'); });
  }
  function cerrarFlota() { var w = pip_; if (w) { pip_ = null; w.close(); } }
  function pintarFlota() {
    var c = pip_.document.querySelector('.en-flota'), z = c && c.querySelector('.en-fl-med'), y = z ? z.scrollTop : 0, m = c && c.querySelector('.en-fl-av'), t = m ? m.textContent : '', antes = c && c.getAttribute('data-f'); if (!c || !h_) return;
    c.innerHTML = vFlota(t); c.setAttribute('data-f', aq_ || ''); z = c.querySelector('.en-fl-med'); if (z && antes === (aq_ || '')) z.scrollTop = y;
  }
  function vFlota(t) {
    var e = h_.encargo, L = e.tipo === 'L', f = fila(aq_), pend = h_.filas.filter(function (x) { return x.pendiente; }).length, ct = enControl(), mir = ct ? porMirar().length : 0, dud = h_.filas.some(function (x) { return x.marca === 'D' && !x.respondida; });
    var h = '<header class="en-fl-cab"><b>' + e_(e.nombre) + '</b><span class="en-num">' + (ct ? 'Faltan ' + mir : (h_.filas.length - pend) + ' de ' + h_.filas.length) + '</span></header>' + tira(h_.filas.map(function (x) { return x.corregir ? 'X' : x.marca || '-'; }).join('')) + '<p class="en-fl-av" role="status">' + e_(t) + '</p>';
    if (!f) return h + (consulta() ? '<p>Elige una fila en la planilla.</p>' : ct ? '<h2 class="en-h2">Muestra comprobada</h2><p>Vuelve a SIGSO para cerrar la empresa o devolverla.</p>' : pend ? '<p>Elige una fila en la planilla.</p>' : '<h2 class="en-h2">' + (dud ? 'Terminaste. Faltan respuestas.' : 'Todo listo') + '</h2><div>' + (dud ? b('Ir al siguiente encargo', 'sig', {}) : b('Entregar', 'entregar', { variante: 'primario' })) + '</div>');
    var r = rutDe(f), vac = [];
    return h + '<div class="en-fl-per"><div><h2>' + e_(f.nombre) + '</h2>' + etMarca(f) + etiquetas(f, L) + '</div><div class="en-fx">' + U.boton({ texto: 'Anterior', sm: true, datos: { en: 'mover', v: -1 } }) + U.boton({ texto: 'Siguiente', sm: true, datos: { en: 'mover', v: 1 } }) + '</div></div>' +
      '<div class="en-fl-med" tabindex="0">' + (dicho(f) || alertas(f, true) ? '<div class="en-fl-di">' + dicho(f) + alertas(f, true) + '</div>' : '') + '<dl class="en-fl-dat">' + (r ? par('RUT', r, '') + par('RUT sin guion', r.replace('-', ''), '') : '') + columnas().map(function (c) { var v = valor(f, c), d = difs(f, c); if (!v && !d && !falta(f, c)) { vac.push(c.t); return ''; } return par(c.k === 'rut' && r ? 'RUT sin DV' : c.t, v, d || (v ? '' : '<span class="en-dif">Falta en el Excel</span>')); }).join('') + '</dl>' + (vac.length && !f.fuera ? '<p class="en-t2">Vacío en el Excel: ' + e_(vac.join(', ')) + '.</p>' : '') +
      (L ? '' : '<details class="en-guia"><summary>Qué hago si…</summary><dl>' + GUIA.map(function (x) { return '<dt>' + e_(x[0]) + '</dt><dd>' + e_(x[1]) + '</dd>'; }).join('') + '</dl></details>') + '</div><div class="en-fl-pie">' + (consulta() ? '<p class="en-t2">Solo consulta: aquí no se marca.</p>' : ct ? panelCt() : panel(f, L)) + '</div>';
  }
  function par(t, v, x) { return '<div><dt>' + e_(t) + '</dt><dd>' + (v ? '<button type="button" data-en="copia" data-t="' + e_(t) + '" data-v="' + e_(v) + '" title="Copiar">' + e_(v) + '</button>' : '') + x + '</dd></div>'; }
  function mover(n) { var l = visibles(), i = l.map(function (f) { return f.fila_id; }).indexOf(aq_) + n; if (l[i]) { aq_ = l[i].fila_id; modo_ = ''; pintar(); ver(); } }
  /** La planilla usa todo el alto que queda: así se ven más personas sin mover la página. */
  function medir() { var c = raiz_ && raiz_.querySelector('.en-plan'); if (!c) return; c.style.setProperty('--en-w', c.clientWidth + 'px'); c.style.setProperty('--en-alto', Math.max(340, window.innerHeight - Math.min(c.getBoundingClientRect().top + window.scrollY, window.innerHeight) - 46) + 'px'); }
  function cDuda(f, L) {
    var rs = L ? [] : p_.reglas.filter(function (r) { return r.motivo === mot_; }), t = f.marca === 'D' && f.duda && !f.duda.respuesta ? f.duda.texto : mot_ === 'GDE' ? f.gde.pregunta : mot_ === 'AV' ? porAviso(f) : L ? '' : motivo(mot_)[2];
    return '<div class="en-sub2">' + (L ? '' : '<div class="sx2-chips">' + (f.gde && f.gde.pregunta ? chip('Según el listado de GDE', 'mot', 'GDE', mot_ === 'GDE') : '') + (porAviso(f) ? chip('Según el Excel', 'mot', 'AV', mot_ === 'AV') : '') + p_.cat.motivos.map(function (x) { return chip(x[1], 'mot', x[0], mot_ === x[0]); }).join('') + '</div>') + rs.map(function (r) { return '<div class="en-avi en-k-ok"><span><b>Esto ya tiene respuesta:</b> ' + e_(r.texto) + '</span>' + b('Me sirve', 'sirve', { datos: { v: r.regla_id } }) + '</div>'; }).join('') +
      U.campo('Tu duda', '<textarea class="sx2-input" id="en-tx" rows="2" maxlength="2000" placeholder="Escribe la duda">' + e_(t) + '</textarea>') + '<div>' + b('Enviar y seguir', 'duda', { variante: 'primario' }) + '</div></div>';
  }
  function vActa(e, n) {
    var c = h_.filas.filter(function (f) { return f.primero; }), er = c.filter(function (f) { return f.primero === 'MAL'; }).length, d = h_.dudas_total || [];
    return U.card({ titulo: 'Resumen de cierre', icono: 'escudo', cuerpo: '<p>' + e_(quien(e.responsable_email)) + ' revisó ' + pl(e.total, 'fila') + (e.seg ? ' en ' + hm(e.seg) : '') + ': ' + marcas(e.tipo).filter(function (x) { return n[x[0]]; }).map(function (x) { return n[x[0]] + ' con «' + x[1] + '»'; }).join(', ') + '.' + (c.length ? ' Se ' + (c.length === 1 ? 'comprobó 1' : 'comprobaron ' + c.length) + ' y ' + (er ? 'se corrigió ' + pl(er, 'error', 'errores') : 'no hubo errores') + '.' : '') + '</p>' + (d.length ? '<details><summary>' + pl(d.length, 'duda') + '</summary><ul class="en-lis">' + d.map(function (x) { return '<li><b>' + e_(x.texto) + '</b> ' + e_(x.respuesta || 'Sin respuesta anotada') + '</li>'; }).join('') + '</ul></details>' : '') });
  }

  // --- Marcar: se ve al instante y se guarda en orden ---------------------------------------------------------------
  function encolar(fn) { enCola_ += 1; cola_ = cola_.then(fn).then(function () { enCola_ -= 1; }, function () { enCola_ -= 1; }); return cola_; }
  function llegar(id, r, foco) {
    if (!r || !r.ok) { mal(r); aq_ = null; enCola_ -= 1; return cargar().then(function () { enCola_ += 1; if (h_) aq_ = primera(); pintar(); }); }
    if (h_ && h_.encargo.encargo_id === id && enCola_ === 1) { notas_ = {}; h_ = r.data; if (v_ === 'hoja' && !modo_ && !escribiendo()) pintar(); }
  }
  function escribiendo() { var a = document.activeElement, z = pip_ && pip_.document.activeElement; if (z && /INPUT|TEXTAREA|SELECT/.test(z.tagName)) return true; return !!a && !!raiz_ && raiz_.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName); }
  function marcar(ids, m, mas) {
    var id = h_.encargo.encargo_id, uno = ids.length === 1 ? fila(ids[0]) : null, d = Object.assign({ encargo_id: id, filas: ids, marca: m }, mas || {}), ob = uno && el_('en-ob');
    if (ob && d.obs === undefined) d.obs = ob.value; clearTimeout(tn_);
    ids.forEach(function (x) { var f = fila(x); f.marca = m; f.pendiente = false; f.respondida = false; f.corregir = ''; if (m !== 'D' && d.obs !== undefined) f.obs = d.obs; if (m === 'D') f.duda = Object.assign({ estado: 'ABIERTA', respuesta: '' }, d.duda); });
    var i = uno ? h_.filas.indexOf(uno) : -1, sg = h_.filas.slice(i + 1).filter(function (f) { return f.pendiente; })[0]; aq_ = sg ? sg.fila_id : primera(); modo_ = '';
    if (doc_().activeElement) doc_().activeElement.blur(); pintar(); ver();
    encolar(function () { return api('marcarEncargo', d).then(function (r) { var ev = r && r.ok && r.data.eventos; return Promise.resolve(llegar(id, r)).then(function () { if (ev) deshacer(id, ev, uno ? uno.nombre + ': ' + marca(h_ ? h_.encargo.tipo : 'T', m) : ids.length + ' marcados'); }); }); });
  }
  /** El aviso con «Deshacer» vive fuera de la pantalla para no perderse al redibujar. */
  function deshacer(id, ev, txt) {
    var D = doc_(), a = D.querySelector('.en-des'); if (a) a.remove(); if (v_ !== 'hoja') return;
    a = D.createElement('div'); a.className = 'en-des sx2'; a.setAttribute('role', 'status'); a.innerHTML = '<span>' + e_(txt) + '</span><button type="button">Deshacer</button>'; D.body.appendChild(a);
    var t = setTimeout(function () { a.remove(); }, 6000);
    a.querySelector('button').addEventListener('click', function () { clearTimeout(t); a.remove(); encolar(function () { return api('deshacerEncargo', { encargo_id: id, eventos: ev }).then(function (r) { if (!r || !r.ok) return mal(r); if (h_ && h_.encargo.encargo_id === id) { h_ = r.data; aq_ = primera(); var f = h_.filas.filter(function (x) { return x.pendiente; }); if (f.length && !fila(aq_)) aq_ = f[0].fila_id; modo_ = ''; pintar(); ver(); } }); }); });
  }
  function ver() {
    var x = raiz_.querySelector('.en-f.es-aqui'), c = raiz_.querySelector('.en-plan'); if (!x || !c) return;
    if (c.scrollHeight > c.clientHeight + 4) { var y = raiz_.querySelector('.en-acc') || x, cr = c.getBoundingClientRect(), a = x.getBoundingClientRect().top - cr.top - 44, z = y.getBoundingClientRect().bottom - cr.bottom; if (a < 0) c.scrollTop += a - 8; else if (z > 0) c.scrollTop += Math.min(z + 8, a); }
    var r = x.getBoundingClientRect(), u = (raiz_.querySelector('.en-acc') || x).getBoundingClientRect(); if (u.bottom > window.innerHeight - 20 || r.top < 70) window.scrollBy(0, Math.min(u.bottom - window.innerHeight + 40, r.top - 120));
  }
  function pedir(m) {
    var f = fila(aq_); if (!f) return; var p = f.datos;
    if (m === 'D') { modo_ = 'D'; if (h_.encargo.tipo === 'L') mot_ = 'OTRO'; else mot_ = f.gde && f.gde.pregunta ? 'GDE' : f.duda && f.marca === 'D' && !f.respondida ? f.duda.motivo : porAviso(f) ? 'AV' : 'CONTRATO'; pintar('#en-tx'); return ver(); }
    if (m === 'F' && h_.encargo.tipo === 'T' && !(/^\d{4}-/.test(p.fq || '') && p.cau)) { modo_ = 'F'; pintar('#en-ff'); if (p.cau) { var s = el_('en-fc'), o1; if (![].some.call(s.options, function (o) { return o.value === p.cau; })) { o1 = doc_().createElement('option'); o1.value = o1.textContent = p.cau; s.appendChild(o1); } s.value = p.cau; } return ver(); }
    marcar([aq_], m);
  }
  function abrirEnc(id) {
    return api('getEncargo', { encargo_id: id, abre: true }).then(function (r) {
      if (!r || !r.ok) return mal(r);
      h_ = r.data; v_ = 'hoja'; if (pip_ && !mia() && !enControl() && !consulta()) cerrarFlota(); modo_ = ''; bus_ = ''; fl_ = enControl() ? 'mu' : mia() ? 'pen' : ''; aq_ = enControl() ? (porMirar()[0] || {}).fila_id || null : mia() ? primera() : pip_ ? (h_.filas[0] || {}).fila_id || null : null; pintar(); window.scrollTo(0, 0);
    });
  }
  function ir(v) { cerrarFlota(); v_ = v; h_ = null; modo_ = ''; bus_ = ''; var a = document.querySelector('.en-des'); if (a) a.remove(); pintar(); window.scrollTo(0, 0); if (v === 'rep') cargarRep(); return cola_.then(function () { return cargar(); }); }
  function control(d) { var x = { encargo_id: h_.encargo.encargo_id, fila_id: aq_ }; return hacer('controlarFilaEncargo', Object.assign(x, d)).then(function (r) { if (!r) return; h_ = r; modo_ = ''; aq_ = (porMirar()[0] || {}).fila_id || null; pintar(); if (aq_) ver(); else window.scrollTo(0, 0); }); }

  // --- Entregar ---------------------------------------------------------------------------------------------------------
  function leerHojas(a) {
    if (/\.xlsx?$/i.test(a.name)) {
      if (!window.SigsoLectorXlsx || typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Este navegador no puede leer Excel. Usa Chrome o Edge actualizado.'));
      return SigsoLectorXlsx.leer(a).then(function (hs) {
        var t = hs.map(function (h) { return h.filas.map(function (f) { return Array.prototype.map.call(f || [], function (c) { return String(c === null || c === undefined ? '' : c).replace(/[\t\r\n]+/g, ' '); }).join('\t'); }).join('\n'); });
        t = t.map(function (x, i) { return { hoja: hs[i].hoja, texto: x }; }); var c = t.filter(function (x) { return /(^|[\t\n])\s*(rut|run|r\.u\.t\.?)\b/i.test(x.texto); }); return c.length ? c : t.slice(0, 1);
      });
    }
    if (!/\.(csv|txt)$/i.test(a.name)) return Promise.reject(new Error('«' + a.name + '» no se puede leer. Ábrelo en Excel y guárdalo como .xlsx.'));
    return a.arrayBuffer().then(function (z) { var x = new TextDecoder('utf-8').decode(z); if (x.indexOf('\ufffd') !== -1) x = new TextDecoder('windows-1252').decode(z); x = x.replace(/^\ufeff/, ''); return [{ texto: x.indexOf('\t') !== -1 ? x : x.replace(/;/g, '\t') }]; });
  }
  function limpio(n) { return n.replace(/\.[a-z]+$/i, '').replace(/\s*\(\d+\)$/, '').replace(/[_]+/g, ' ').replace(/^(planilla|personal|trabajadores|n[oó]mina)( de)?\s+/i, '').trim(); }
  function sumar(files) {
    var l = [].slice.call(files || []), rev = null; if (!l.length) return;
    return Promise.all(l.map(function (a) { return leerHojas(a).then(function (t) { if (esRevision(t)) { rev = t; return []; } return t.map(function (x) { return { nombre: t.length > 1 ? x.hoja : limpio(a.name), archivo: a.name, texto: x.texto, responsable_email: '' }; }); }, function (er) { aviso(er.message, 'error'); return []; }); })).then(function (r) { r.forEach(function (x) { if (x.length > 1) aviso('«' + x[0].archivo + '» trae ' + x.length + ' hojas: revisa la lista y quita lo que no va.'); nue_.items = nue_.items.concat(x); }); if (rev && nue_.items.length) aviso('Entrega primero los listados y después sube el Excel de revisión.'); else if (rev) return revision(rev); return previa(); });
  }
  function previa() {
    if (!nue_.items.length) { nue_.previa = null; pintar(); return; }
    return api('crearEncargos', { tipo: 'T', items: nue_.items }).then(function (r) { if (!r || !r.ok) return mal(r);
      var pv = r.data.items; if (pv.some(function (v) { return v.partes; })) { nue_.items = nue_.items.reduce(function (l, x, i) { return l.concat(pv[i].partes ? pv[i].partes.map(function (q) { return { nombre: q.nombre, texto: q.texto, archivo: x.archivo, responsable_email: x.responsable_email, partida: true }; }) : [x]); }, []); return previa(); }
      nue_.items.forEach(function (x, i) { if (!x.responsable_email && pv[i].actualiza) x.responsable_email = pv[i].actualiza.responsable_email; }); nue_.previa = pv; pintar(); });
  }
  function carga(em) { return p_.encargos.reduce(function (n, e) { return n + (e.responsable_email === em && !e.entregado_en && !e.cerrado_en ? e.pendientes : 0); }, 0) + (nue_.tipo === 'T' ? nue_.items.reduce(function (n, x, i) { return n + (x.responsable_email === em && nue_.previa && nue_.previa[i] && !nue_.previa[i].actualiza && !nue_.previa[i].unida ? nue_.previa[i].filas - nue_.previa[i].traen : 0); }, 0) : 0); }
  function revisan() { var r = p_.equipo.filter(function (x) { return x.rol !== 'SUPERVISOR'; }); return r.length ? r : p_.equipo; }
  function vNuevo() {
    var N = nue_, pv = N.previa || [], ok = N.tipo === 'L' ? N.nombre.trim() && N.lista.trim() && N.para : N.items.length && N.previa && N.items.every(function (x, i) { return pv[i] && (pv[i].unida || (x.responsable_email && !pv[i].problema)); });
    var pie = U.campo('Plazo', '<input class="sx2-input" type="date" data-ec="plazo" min="' + p_.hoy + '" value="' + e_(N.plazo) + '">') + b('Entregar', 'crear', { variante: 'primario', deshabilitado: !ok || N.ocupado });
    var h = lk('Volver a Empresas', 'v', { v: 'ini' }) + cab('Entregar un encargo') + '<div class="sx2-chips">' + chip('Revisión de trabajadores', 'tipo', 'T', N.tipo === 'T') + chip('Otra tarea con lista', 'tipo', 'L', N.tipo === 'L') + '</div>';
    if (N.tipo === 'L') return h + '<section class="sx2-card en-form">' + U.campo('Nombre de la tarea', '<input class="sx2-input" data-ei="nombre" maxlength="160" value="' + e_(N.nombre) + '" placeholder="Por ejemplo: Revisar contratos sin firma">') + U.campo('Lista, un ítem por línea', '<textarea class="sx2-input" rows="7" id="en-lista" data-ei="lista" placeholder="Pega aquí una o más columnas de Excel">' + e_(N.lista) + '</textarea>', 'La primera columna es el ítem; lo demás queda como detalle. Se marca con Listo, No aplica o Consultar.') + '<div class="en-fx en-fx--f">' + U.campo('Para', '<select class="sx2-input" data-ec="para">' + ops(N.para, 'Elegir') + '</select>') + pie + '</div></section>';
    var arch = '<label class="sx2-boton sx2-boton--' + (N.items.length ? 'secundario' : 'primario') + ' en-arch">' + (N.items.length ? 'Agregar más' : 'Elegir archivos') + '<input type="file" multiple accept=".xlsx,.xls,.csv,.txt" data-ec="arch"></label>';
    if (!N.items.length) return h + '<div class="en-sol js-en-sol">' + U.ico('subir', 28) + '<h2 class="en-h2">Suelta aquí todos los Excel del correo</h2><p class="en-t2">También los que ya vienen anotados: si subes el original y el anotado, SIGSO los junta. Si un Excel trae varias empresas, SIGSO las separa; si una ya está cargada, la actualiza.</p>' + arch + '</div>';
    return h + '<section class="en-caja js-en-sol">' + N.items.map(function (x, i) {
      var v = pv[i] || { filas: 0, avisos: [], problema: '' };
      if (v.unida && !v.problema) return '<div class="en-item"><div><b>' + e_(x.archivo || x.nombre) + '</b><p class="en-act">Es la misma gente de «' + e_(v.unida) + '»: se juntan y se completan entre sí.</p></div><span class="en-num">' + pl(v.filas, 'trabajador', 'trabajadores') + '</span><span></span>' + U.boton({ icono: 'equis', soloIcono: true, sm: true, variante: 'fantasma', titulo: 'Quitar ' + (x.archivo || x.nombre), datos: { en: 'sacar', i: i } }) + '</div>';
      return '<div class="en-item"><div><input class="sx2-input" data-ec="nom" data-i="' + i + '" value="' + e_(x.nombre) + '" maxlength="160" aria-label="Nombre de la empresa">' + (v.problema ? '<p class="en-mal">' + e_(v.problema) + '</p>' : '') + (v.corrido && v.problema ? b('Acomodar los títulos', 'acomodar', { sm: true, datos: { i: i } }) : '') + (v.actualiza && !v.problema ? '<p class="en-act"><b>Ya está en SIGSO como «' + e_(v.actualiza.nombre) + '»: se actualiza.</b> ' + [pl(v.actualiza.calzan, 'fila calza', 'filas calzan'), v.actualiza.nuevas ? pl(v.actualiza.nuevas, 'fila nueva', 'filas nuevas') : '', v.actualiza.sobran ? v.actualiza.sobran + ' que no vienen en este Excel se conservan' : '', v.actualiza.notas ? v.actualiza.notas + ' del control anterior pasan a aviso' : ''].filter(Boolean).join(' · ') + '. Lo marcado en SIGSO no cambia; lo anotado en el Excel se pone al día.</p>' : '') + (v.traen ? '<p class="en-t2">Trae ' + pl(v.traen, 'fila ya marcada', 'filas ya marcadas') + ': se conservan.</p>' : '') +
        (v.columnas && v.columnas.length && !v.problema ? '<details class="en-avisos"><summary>Se cargan ' + v.columnas.length + ' columnas</summary><p class="en-lis">' + e_(v.columnas.join(', ')) + '</p></details>' : '') + (v.apuntes && v.apuntes.length && !v.problema ? '<details class="en-avisos"><summary>' + pl(v.apuntes.length, 'nota', 'notas') + ' del Excel</summary><ul class="en-lis">' + v.apuntes.map(function (t) { return '<li>' + e_(t) + '</li>'; }).join('') + '</ul></details>' : '') + (v.avisos.length && !v.problema ? '<details class="en-avisos"><summary>' + e_(v.avisos.map(function (a) { return a.texto; }).join(' · ')) + '</summary><ul class="en-lis">' + v.avisos.map(function (a) { return '<li><b>' + e_(a.texto) + (a.personas.length ? ':' : '') + '</b> ' + e_(a.personas.join(', ')) + '</li>'; }).join('') + '</ul></details>' : '') + '</div><span class="en-num">' + (v.filas ? pl(v.filas, 'trabajador', 'trabajadores') : '') + '</span><select class="sx2-input" data-ec="resp" data-i="' + i + '" aria-label="Para quién es ' + e_(x.nombre) + '">' + ops(x.responsable_email, 'Elegir') + '</select>' + U.boton({ icono: 'equis', soloIcono: true, sm: true, variante: 'fantasma', titulo: 'Quitar ' + x.nombre, datos: { en: 'sacar', i: i } }) + '</div>';
    }).join('') + '</section><div class="en-sp"><div class="en-fx">' + arch + b('Repartir parejo', 'parejo', {}) + '<span class="en-t2 en-num">Quedarían con: ' + revisan().map(function (x) { return e_(x.nombre.split(' ')[0]) + ' ' + carga(x.usuario_email); }).join(', ') + ' por marcar.</span></div><div class="en-fx en-fx--f">' + pie + '</div></div>';
  }

  // --- Dudas ----------------------------------------------------------------------------------------------------------------
  /** Una sola salida hacia afuera: las dudas y quienes están en GDE sin venir en el Excel, por empresa. */
  function paraEnviar() { return p_.encargos.map(function (e) { var d = p_.dudas.filter(function (x) { return x.encargo_id === e.encargo_id; }); return { e: e, d: d.length, n: d.filter(function (x) { return x.estado === 'ABIERTA'; }).length }; }).filter(function (x) { return !x.e.cerrado_en && (x.d || x.e.fuera); }); }
  function fDocumento(solo) {
    var l = paraEnviar(); if (!l.length) return aviso('No hay dudas abiertas ni personas fuera del Excel.');
    var marca = function (x) { return solo ? x.e.encargo_id === solo : x.n || (x.e.fuera && !x.e.enviado_en); }, texto = '';
    U.formulario({ titulo: 'Documento para Administración', boton: 'Generar', ocupado: 'Generando…', campos: '<p class="en-t2">Trae, por empresa, cada pregunta una sola vez con sus personas, y quienes están en GDE sin venir en el Excel. La última columna queda para responder.</p><fieldset class="en-elige"><legend>Empresas</legend>' + l.map(function (x) { return '<label><input type="checkbox" class="js-en-doc" value="' + x.e.encargo_id + '"' + (marca(x) ? ' checked' : '') + '><span><b>' + e_(x.e.nombre) + '</b><span class="en-t2">' + [x.d ? pl(x.d, 'persona con duda', 'personas con duda') : '', x.e.fuera ? x.e.fuera + ' en GDE y no en el Excel' : ''].filter(Boolean).join(' · ') + (x.e.enviado_en ? ' · ya generado el ' + dm(x.e.enviado_en.slice(0, 10)) : '') + '</span></span></label>'; }).join('') + '</fieldset>' +
      U.campo('Formato', '<select class="sx2-input" name="formato"><option value="WORD">Word para adjuntar</option><option value="TEXTO">Texto para pegar en el correo</option></select>') + '<label class="en-fx"><input type="checkbox" name="consultar" value="1" checked> Marcar como consultadas</label>',
      enviar: function (d, form) { d.encargos = [].map.call(form.querySelectorAll('.js-en-doc:checked'), function (x) { return x.value; }); return api('documentoEncargo', d); },
      listo: function (r) { r = r.data; cargar(); if (r.texto) { copiar(r.texto).then(function (ok) { if (ok) aviso('Texto copiado: pégalo en tu correo.'); else U.drawer({ titulo: 'Texto para el correo', cuerpo: '<textarea class="sx2-input" id="en-msj">' + e_(r.texto) + '</textarea>' }); }); return; } bajarB64(r); aviso('Documento descargado. Adjúntalo en tu correo: SIGSO no lo envía.'); } });
  }
  function bajarB64(r) { var bin = atob(r.contenido_base64), x = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) x[i] = bin.charCodeAt(i); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: r.mime })); a.download = r.nombre_archivo; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
  function vDudas() {
    var ds = p_.dudas, g = {}; ds.forEach(function (d) { (g[d.motivo] = g[d.motivo] || []).push(d); });
    var junta = function (l) { var m = {}, o = []; l.forEach(function (d) { var k = d.encargo_id + '|' + d.pregunta.toLowerCase(); if (!m[k]) { m[k] = []; o.push(m[k]); } m[k].push(d); }); return o.sort(function (x, y) { return y.length - x.length; }); }, tot = 0;
    var cu = Object.keys(g).sort(function (x, y) { return g[y].length - g[x].length; }).map(function (k) { var js = junta(g[k]); tot += js.length; return '<section><h2 class="en-h2">' + e_(motivo(k)[1]) + ' <span class="en-t2">' + js.length + '</span></h2><div class="en-caja">' + js.map(function (l) {
      var d = l[0], n = l.length, ids = l.map(function (x) { return x.duda_id; }).join(' ');
      return '<div class="en-duda"><div class="en-sp"><div><b>' + e_(d.pregunta) + '</b><span class="en-t2">' + e_(corto(d.de)) + ' · ' + e_(d.encargo) + ' · ' + (n === 1 ? e_(d.nombre) + (d.rut ? ' · ' + e_(d.rut) : '') : n + ' personas') + '</span>' + (n > 1 && !sep_[d.duda_id] ? '<details><summary class="en-t2">Ver a las ' + n + ' personas</summary><ul class="en-lis">' + l.map(function (x) { return '<li>' + e_(x.nombre) + (x.rut ? ' · ' + e_(x.rut) : '') + '</li>'; }).join('') + '</ul></details>' : '') + '</div>' + (d.estado === 'CONSULTADA' ? mk('Consultada', 'du') : '') + '</div>' + (sep_[d.duda_id] ? '<div class="en-sep">' + l.map(function (x) { return '<label><span>' + e_(x.nombre) + (x.rut ? '<span class="en-t2">' + e_(x.rut) + '</span>' : '') + '</span><input class="sx2-input en-resp" id="en-r-' + x.duda_id + '" data-id="' + x.duda_id + '" data-ids="' + x.duda_id + '" data-g="' + d.duda_id + '" maxlength="2000" placeholder="Respuesta"></label>'; }).join('') + '<div class="en-fx">' + b('Guardar las escritas', 'varias', { datos: { id: d.duda_id }, variante: 'primario' }) + lk('Una respuesta para todas', 'sep', { id: d.duda_id }) + '</div></div></div>' : '<div class="en-fx"><input class="sx2-input en-resp" id="en-r-' + d.duda_id + '" data-id="' + d.duda_id + '" data-ids="' + ids + '" maxlength="2000" placeholder="' + (n > 1 ? 'Una respuesta para las ' + n + ' personas' : 'Escribe la respuesta') + '" aria-label="Respuesta">' + b('Responder', 'res', { datos: { id: d.duda_id } }) + b('Responder y usar siempre', 'res', { datos: { id: d.duda_id, v: '1' } }) + (n > 1 ? lk('Responder por separado', 'sep', { id: d.duda_id }) : '') + '</div></div>');
    }).join('') + '</div></section>'; }).join('');
    return cab(ds.length ? pl(tot, 'duda abierta', 'dudas abiertas') : 'No hay dudas abiertas', ds.length ? 'Sobre ' + pl(ds.length, 'persona') + '. Responde aquí y le llega a quien preguntó; lo que no sepas, envíalo a Administración en un documento. En «Subir respuestas» va el Word respondido o el Excel de revisión.' : '', (ds.length ? '<label class="sx2-boton sx2-boton--secundario en-arch">' + U.ico('subir', 16) + 'Subir respuestas<input type="file" accept=".docx,.xlsx" data-ec="wresp"></label>' : '') + (paraEnviar().length ? b('Documento para Administración', 'doc', { variante: 'primario', icono: 'descargar' }) : '')) + cu +
      (p_.reglas.length ? '<section><h2 class="en-h2">Respuestas que se usan siempre</h2><p class="en-t2">Las ve todo el equipo: no escribas nombres ni RUT.</p><div class="en-caja">' + p_.reglas.map(function (r) { return '<div class="en-duda en-sp"><div><b>' + e_(motivo(r.motivo)[1]) + '</b><span>' + e_(r.texto) + '</span></div>' + lk('Quitar', 'regla', { v: r.regla_id }) + '</div>'; }).join('') + '</div></section>' : '');
  }
  /** El Word que volvió respondido: cada respuesta calza por empresa, pregunta y RUT. Se muestra antes de guardar. */
  function leerRespuestas(a) {
    if (/\.xlsx?$/i.test(a.name)) return leerHojas(a).then(function (t) { return esRevision(t) ? revision(t) : aviso('Ese Excel no trae las hojas «Control» ni «Reunión». Los listados de personal se suben en «Entregar Excel».', 'error'); }, function (er) { aviso(er.message, 'error'); });
    if (!/\.docx$/i.test(a.name)) return aviso('Tiene que ser el Word (.docx) que generó SIGSO, con la columna «Respuesta» completada.', 'error');
    var n1 = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }, r1 = function (t) { return String(t || '').replace(/[^0-9kK]/g, '').toLowerCase(); };
    return SigsoLectorXlsx.word(a).then(function (l) {
      var emp = '', preg = '', col = -1, vac = 0, no = [], si = {}, emps = {}; p_.encargos.forEach(function (e) { emps[n1(e.nombre)] = e.encargo_id; });
      l.forEach(function (x) {
        if (x.p) { var k = n1(x.p); if (emps[k]) { emp = emps[k]; preg = ''; } else if (/^\d+\. /.test(x.p)) preg = n1(x.p.replace(/^\d+\. /, '')); col = -1; return; }
        var c = x.fila, h = c.map(n1).indexOf('respuesta'); if (h !== -1) { col = h; return; } if (col === -1 || !emp || !c[0]) return;
        if (!c[col]) { vac += 1; return; }
        var de = p_.dudas.filter(function (d) { return d.encargo_id === emp && !si[d.duda_id] && (d.rut ? r1(d.rut) === r1(c[1]) : n1(d.nombre) === n1(c[0])); }), d = de.filter(function (y) { return n1(y.pregunta) === preg; })[0] || (de.length === 1 ? de[0] : null);
        if (d) si[d.duda_id] = { d: d, r: c[col] }; else no.push(c[0]);
      });
      var ks = Object.keys(si); if (!ks.length) return aviso(vac ? 'Ese Word no trae respuestas: la columna «Respuesta» está vacía.' : 'No se encontraron respuestas para las dudas abiertas.', 'error');
      U.formulario({ titulo: pl(ks.length, 'respuesta encontrada', 'respuestas encontradas'), boton: ks.length === 1 ? 'Guardar la respuesta' : 'Guardar las ' + ks.length, campos: '<p class="en-t2">Revísalas antes de guardar.' + (vac ? ' ' + pl(vac, 'persona sigue', 'personas siguen') + ' sin respuesta.' : '') + (no.length ? ' No calzan con ninguna duda abierta: ' + e_(no.join(', ')) + '.' : '') + '</p>' + ks.map(function (k) { var x = si[k]; return U.campo(e_(x.d.nombre) + ' · ' + e_(x.d.encargo), '<input class="sx2-input" name="' + e_(k) + '" maxlength="2000" value="' + e_(x.r) + '">', e_(x.d.pregunta)); }).join(''),
        aviso: 'Respuestas guardadas: ya le llegaron a quien preguntó.', enviar: function (d) { return api('responderDudaEncargo', { respuestas: ks.filter(function (k) { return String(d[k] || '').trim(); }).map(function (k) { return { duda_id: k, respuesta: d[k] }; }) }); }, listo: function () { cargar(); } });
    }, function () { aviso('No se pudo leer ese Word. Ábrelo, guárdalo de nuevo como .docx y vuelve a subirlo.', 'error'); });
  }
  /** El Excel de revisión: respuestas de la reunión y lo visto en GDE. Se muestra completo antes de guardar. */
  function esRevision(t) { return t.some(function (x) { return /^(control|reuni[oó]n)/i.test(x.hoja || '') && /empresa/i.test(x.texto) && /(qu[eé] hacer|respuesta)/i.test(x.texto); }); }
  function revision(t) {
    var env = { hojas: t.map(function (x) { return { hoja: x.hoja, texto: x.texto }; }) };
    return hacer('cargarRevisionEncargos', env).then(function (r) {
      if (!r) return;
      var falta = r.sin_empresa.length ? '<p class="en-mal">Aún no están en SIGSO, sube primero su Excel: ' + e_(r.sin_empresa.join(', ')) + '.</p>' : '';
      if (!r.total) { U.drawer({ titulo: 'Nada nuevo que cargar', cuerpo: '<p>Lo que trae ese Excel ya está en SIGSO.</p>' + falta }); return; }
      var cam = r.preguntas.concat(r.respuestas).filter(function (x) { return x.cambia; }).length;
      var g = function (l, ti, ex) { return l.length ? '<details class="en-avisos"><summary><b>' + l.length + '</b> ' + ti + '</summary><p class="en-t2">' + ex + '</p><ul class="en-lis">' + l.map(function (x) { return '<li><b>' + e_(x.nombre) + '</b> · ' + e_(x.empresa) + (x.cambia ? ' · estaba en «' + e_(marca('T', x.cambia)) + '»' : '') + '<br>' + e_(x.texto) + '</li>'; }).join('') + '</ul></details>' : ''; };
      U.formulario({ titulo: 'Excel de revisión', boton: 'Cargar en SIGSO', ocupado: 'Cargando…', campos: '<p class="en-t2">Esto quedará en la ficha de cada trabajador.</p>' + falta +
        g(r.respuestas, 'con respuesta', 'Vuelven a quien revisa para que las termine.') + g(r.preguntas, 'por preguntar', 'Quedan en «Consultar», con la pregunta exacta y lo que ya se respondió.') + g(r.nuevas, 'en GDE y no en el Excel', 'Se agregan a su empresa, con su consulta.') + g(r.notas, 'con una nota', 'No cambian de marca.') +
        (r.apuntes ? '<p>' + pl(r.apuntes, 'nota general', 'notas generales') + ' de empresa.</p>' : '') + (cam ? '<p><b>' + (cam === 1 ? '1 trabajador ya marcado pasa' : cam + ' trabajadores ya marcados pasan') + ' a «Consultar».</b> Su marca anterior queda anotada.</p>' : '') + (r.sin_fila.length ? '<p class="en-mal">No se encontraron en su empresa: ' + e_(r.sin_fila.join(', ')) + '.</p>' : ''),
        aviso: 'Respuestas y hallazgos cargados.', enviar: function () { return api('cargarRevisionEncargos', Object.assign({ confirmar: true }, env)); }, listo: function () { cargar(); } });
    });
  }
  function varias(g) {
    var l = [].filter.call(raiz_.querySelectorAll('.en-resp[data-g="' + g + '"]'), function (x) { return x.value.trim(); }); if (!l.length) return aviso('Escribe al menos una respuesta.', 'error');
    return hacer('responderDudaEncargo', { respuestas: l.map(function (x) { return { duda_id: x.getAttribute('data-id'), respuesta: x.value.trim() }; }) }, l.length === 1 ? 'Respuesta enviada.' : l.length + ' respuestas enviadas.').then(function (r) { if (r) { delete sep_[g]; cargar(); } });
  }
  function responder(id, siempre) {
    var i = document.getElementById('en-r-' + id), t = i.value.trim(); if (!t) { i.focus(); return aviso('Escribe la respuesta primero.', 'error'); }
    var otras = {}; [].forEach.call(raiz_.querySelectorAll('.en-resp'), function (x) { if (x !== i && x.value) otras[x.id] = x.value; });
    return hacer('responderDudaEncargo', { duda_id: i.getAttribute('data-ids').split(' '), respuesta: t, siempre: siempre }, 'Respuesta enviada.').then(function (r) { if (r) return cargar().then(function () { Object.keys(otras).forEach(function (k) { var x = document.getElementById(k); if (x) x.value = otras[k]; }); }); });
  }

  // --- Reporte ------------------------------------------------------------------------------------------------------------------
  function cargarRep() { return hacer('getReporteEncargos', rango_).then(function (r) { if (r) { rep_ = r; if (v_ === 'rep') pintar(); } }); }
  /** El avance de hoy: no depende de los tiempos ni de las fechas. */
  function avances() {
    var suma = function (l, k) { return l.reduce(function (n, e) { return n + (k === 'total' || k === 'fuera' ? e[k] : e.n[k] || 0); }, 0); }, es = p_.encargos.slice().sort(function (x, y) { return (x.responsable_email || '').localeCompare(y.responsable_email || '') || x.nombre.localeCompare(y.nombre, 'es'); });
    return { es: es, gente: es.map(function (e) { return e.responsable_email; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).map(function (em) { var l = es.filter(function (e) { return e.responsable_email === em; }); return { em: em, nombre: corto(em) || 'Sin asignar', l: l, c: l.filter(function (e) { return e.cerrado_en; }).length }; }), suma: suma };
  }
  var RC = [['total', 'Filas'], ['R', 'Revisado'], ['I', 'Ingresado'], ['C', 'Corregido'], ['F', 'Finiquitado'], ['D', 'Consultar'], ['X', 'Por corregir'], ['-', 'Pendiente'], ['fuera', 'En GDE y no en el Excel']];
  function vAvances() {
    var A1 = avances(); if (!A1.es.length) return '';
    var fr = function (t, l, x, c) { return '<tr' + (c ? ' class="en-tot"' : '') + '><td>' + t + '</td>' + RC.map(function (k) { return '<td>' + (A1.suma(l, k[0]) || '<span class="en-t2">0</span>') + '</td>'; }).join('') + '<td>' + x + '</td></tr>'; }, tab = function (c, u) { return '<div class="en-sc"><table class="en-dt en-av"><thead><tr><th></th>' + RC.map(function (k) { return '<th>' + k[1] + '</th>'; }).join('') + '<th>' + u + '</th></tr></thead><tbody>' + c + '</tbody></table></div>'; };
    var T = A1.es.filter(function (e) { return e.tipo === 'T'; }), li = listas(A1.es), sm = function (k) { return A1.suma(A1.es, k); }, cif = function (n, t) { return '<div><b>' + n + '</b>' + t + '</div>'; };
    var linea = function (t, x, l) { var y = listas(l); return '<div class="en-gr"><span><b>' + e_(t) + '</b><span class="en-t2">' + x + '</span></span>' + pila(l) + '<b class="en-num">' + y.pct + ' %</b></div>'; };
    return '<section class="en-cif en-cif--4">' + cif(li.pct + ' %', 'de los trabajadores listos') + cif(T.filter(function (e) { return e.cerrado_en; }).length + ' de ' + Math.max(p_.meta, T.length), 'empresas cerradas') + cif(sm('-') + sm('X'), 'pendientes') + cif(sm('D'), 'esperan respuesta') + '</section>' +
      U.card({ titulo: 'Avance', cuerpo: leyenda(A1.es) + '<h3 class="en-h3">Por persona</h3>' + A1.gente.map(function (g) { var y = listas(g.l); return linea(g.nombre, y.n + ' de ' + y.t + ' listos · ' + pl(g.l.length, 'empresa'), g.l); }).join('') +
        '<h3 class="en-h3">Por empresa</h3>' + A1.es.slice().sort(function (x, y) { return listas([y]).pct - listas([x]).pct || x.nombre.localeCompare(y.nombre, 'es'); }).map(function (e) { var y = listas([e]); return linea(e.nombre, y.n + ' de ' + y.t + ' · ' + e_(corto(e.responsable_email) || 'Sin asignar'), [e]); }).join('') + '<p class="en-t2">El porcentaje cuenta a quienes ya tienen marca y no esperan respuesta ni corrección.</p>' }) +
      '<details class="en-cifras"><summary>Ver las cifras en tabla</summary>' + U.card({ titulo: 'Por persona', cuerpo: tab(A1.gente.map(function (g) { return fr('<b>' + e_(g.nombre) + '</b><span class="en-t2">' + pl(g.l.length, 'empresa') + '</span>', g.l, g.c); }).join('') + fr('<b>Total</b>', A1.es, A1.es.filter(function (e) { return e.cerrado_en; }).length, 1), 'Cerradas') }) +
      U.card({ titulo: 'Por empresa', cuerpo: tab(A1.es.map(function (e) { return fr('<b>' + e_(e.nombre) + '</b><span class="en-t2">' + e_(corto(e.responsable_email) || 'Sin asignar') + ' · plazo ' + dm(e.plazo) + '</span>', [e], mk.apply(null, EST[e.estado])); }).join(''), 'Estado') }) + '</details>';
  }
  function vReporte() {
    if (!rep_) return cab('Reporte') + U.esqueleto('tabla', 6);
    var R = rep_, P = R.personas, col = ['var(--sx-primario)', 'var(--sx-alerta)', 'var(--mod-proyectos)', 'var(--sx-ok)'], fr = function (t, f) { return '<tr><td>' + t + '</td>' + P.map(function (x) { return '<td>' + f(x) + '</td>'; }).join('') + '</tr>'; }, tab = function (c) { return '<div class="en-sc"><table class="en-dt"><thead><tr><th></th>' + P.map(function (x) { return '<th>' + e_(x.nombre.split(' ')[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' + c + '</tbody></table></div>'; };
    var h = cab('Reporte', 'Cómo va cada empresa y cada persona.', b('Descargar', 'bajarRep', { icono: 'descargar', variante: 'primario' })) + vAvances();
    h += '<div class="en-sp"><h2 class="en-h2">Tiempo y aciertos</h2><div class="en-fx en-fx--f">' + U.campo('Desde', '<input class="sx2-input" type="date" data-ec="desde" value="' + rango_.desde + '">') + U.campo('Hasta', '<input class="sx2-input" type="date" data-ec="hasta" value="' + rango_.hasta + '">') + '</div></div>';
    if (!P.some(function (x) { return x.filas; })) return h + nada('Todavía no hay tiempos', 'Se miden cuando marcan en SIGSO. Lo que venía anotado en los Excel sí cuenta en el avance de arriba.', 'grafico');
    var t = R.dudas.reduce(function (n, d) { return n + d.n; }, 0), d0 = R.dudas[0], mx = R.encargos.length ? R.encargos[0].seg : 1, serie = P.map(function (x, i) { return { n: x.nombre.split(' ')[0], c: col[i % 4], v: x.por_dia }; }).filter(function (s) { return s.v.some(function (y) { return y !== null; }); });
    return h + '<div class="en-dos">' + U.card({ titulo: 'Por persona', cuerpo: tab(fr('Encargos entregados', function (x) { return x.terminados; }) + fr('Entregados a tiempo', function (x) { return x.terminados ? x.a_tiempo + ' de ' + x.terminados : ''; }) + fr('Filas marcadas', function (x) { return x.filas; }) + fr('Tiempo de trabajo', function (x) { return hm(x.seg); }) + fr('Promedio por encargo', function (x) { return x.seg_encargo === null ? '' : hm(x.seg_encargo); }) + fr('Bien a la primera', function (x) { return x.comprobadas ? Math.round(x.bien * 100 / x.comprobadas) + ' %' : 'Sin comprobar'; }) + fr('Filas que comprobaste', function (x) { return x.comprobadas; }) + fr('Dudas cada 100 filas', function (x) { return x.filas ? Math.round(x.dudas * 100 / x.filas) : ''; })) }) +
      U.card({ titulo: 'Minutos según el trabajo', cuerpo: '<p class="en-t2">La comparación más justa: ingresar toma más que revisar.</p>' + tab(p_.cat.marcas.T.map(function (m, i) { return fr(m[1], function (x) { var y = x.por_marca[i]; return y.n >= 3 ? d1(y.seg) : '<span class="en-t2">Pocos casos</span>'; }); }).join('')) }) +
      U.card({ titulo: 'Minutos por persona que coincide', cuerpo: serie.length && R.dias.length > 1 ? grafico(serie, R.dias) : '<p class="en-t2">Se muestra desde el segundo día con al menos 3 revisados.</p>' }) +
      U.card({ titulo: 'Dudas frecuentes', cuerpo: t ? '<p class="en-t2">«' + e_(motivo(d0.motivo)[1]) + '» explica ' + d0.n + ' de ' + t + '.' + (R.con_regla.indexOf(d0.motivo) === -1 && d0.motivo !== 'OTRO' && d0.n > 1 ? ' Una respuesta para usar siempre evitaría repetirla.' : '') + '</p>' + R.dudas.map(function (d) { return '<div class="en-bar"><span>' + e_(motivo(d.motivo)[1]) + '</span><span><i class="en-du" style="width:' + d.n * 100 / d0.n + '%"></i></span><b>' + d.n + '</b></div>'; }).join('') : '<p class="en-t2">No hubo dudas.</p>' }) + '</div>' +
      (R.encargos.length ? U.card({ titulo: 'Tiempo por encargo', cuerpo: R.encargos.map(function (e) { var i = P.map(function (x) { return x.email; }).indexOf(e.responsable_email); return '<div class="en-bar"><span>' + e_(e.nombre) + '<span class="en-t2">' + e_(corto(e.responsable_email)) + ' · ' + pl(e.total, 'fila') + '</span></span><span><i style="width:' + e.seg * 100 / mx + '%;background:' + col[Math.max(i, 0) % 4] + '"></i></span><b>' + hm(e.seg) + '</b></div>'; }).join('') }) : '') + '<p class="en-t2">El tiempo se cuenta de una marca a la siguiente y una pausa suma 20 minutos como máximo. Es una aproximación: el trabajo ocurre en GDE.</p>';
  }
  function grafico(S, dias) {
    var W = 560, H = 230, mx = Math.max.apply(null, S.map(function (s) { return Math.max.apply(null, s.v.map(function (x) { return x || 0; })); })) / 60, paso = mx > 8 ? 5 : mx > 4 ? 2 : mx > 1.6 ? 1 : .5, top = Math.max(paso, Math.ceil(mx / paso) * paso), X = function (i) { return 44 + i * (W - 150) / Math.max(1, dias.length - 1); }, Y = function (m) { return H - 30 - m / top * (H - 48); }, g = '', fin = [], cada = Math.ceil(dias.length / 7);
    for (var m = 0; m <= top + .001; m += paso) g += '<line x1="44" x2="' + (W - 96) + '" y1="' + Y(m) + '" y2="' + Y(m) + '" class="en-eje"/><text x="34" y="' + (Y(m) + 4) + '" text-anchor="end">' + String(m).replace('.', ',') + '</text>';
    dias.forEach(function (d, i) { if (i % cada === 0) g += '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + dm(d) + '</text>'; });
    S.forEach(function (s) { var p = s.v.map(function (y, i) { return y === null ? null : [X(i), Y(y / 60), y]; }).filter(Boolean), u = p[p.length - 1]; g += '<polyline points="' + p.map(function (q) { return q[0] + ',' + q[1]; }).join(' ') + '" fill="none" style="stroke:' + s.c + '" stroke-width="2.5"/>' + p.map(function (q) { return '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="4" style="fill:' + s.c + '"/>'; }).join(''); fin.push({ x: u[0], y: u[1], t: s.n + ' ' + d1(u[2]), c: s.c }); });
    fin.sort(function (a, z) { return a.y - z.y; }).forEach(function (q, i) { if (i && q.y - fin[i - 1].y < 16) q.y = fin[i - 1].y + 16; g += '<text x="' + (q.x + 10) + '" y="' + (q.y + 4) + '" style="fill:' + q.c + ';font-weight:600">' + e_(q.t) + '</text>'; });
    return '<svg class="en-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Minutos por persona que coincide, por día">' + g + '</svg>';
  }

  // --- Equipo --------------------------------------------------------------------------------------------------------------------
  function vEquipo() {
    return cab('Equipo', p_.yo.rol ? 'Quien revisa ve solo sus encargos. La supervisión ve todo.' : 'Administras SIGSO, así que puedes armar el equipo. Los datos de las personas los ve solo quien está en la lista.', p_.yo.da_acceso ? b('Dar acceso', 'acceso', { variante: 'primario', datos: { v: '' } }) : '') + (p_.equipo.length ? '<div class="en-caja">' + p_.equipo.map(function (x) { return '<div class="en-duda en-sp"><div><b>' + e_(x.nombre) + '</b><span class="en-t2">' + e_(x.usuario_email) + '</span></div><div class="en-fx">' + (x.rol === 'SUPERVISOR' ? 'Supervisión' : 'Revisa') + lk('Cambiar', 'acceso', { v: x.usuario_email }) + '</div></div>'; }).join('') + '</div>' : nada('Nadie todavía', 'Agrega primero a quien supervisa.', 'equipo'));
  }
  function fAcceso(em) {
    var x = p_.equipo.filter(function (y) { return y.usuario_email === em; })[0], n = !x; x = x || { usuario_email: '', nombre: '', rol: p_.equipo.length ? 'REVISOR' : 'SUPERVISOR' };
    U.formulario({ titulo: n ? 'Dar acceso' : x.nombre, campos: U.campo('Correo de su cuenta de SIGSO', '<input class="sx2-input" type="email" name="usuario_email" value="' + e_(x.usuario_email) + '"' + (n ? '' : ' readonly') + '>') + U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="120" value="' + e_(x.nombre) + '">') + U.campo('Qué hace', '<select class="sx2-input" name="rol"><option value="REVISOR">Revisa: ve solo sus encargos</option><option value="SUPERVISOR"' + (x.rol === 'SUPERVISOR' ? ' selected' : '') + '>Supervisión: ve todo, responde y cierra</option></select>') + (n ? '' : '<label class="en-fx"><input type="checkbox" name="quitar" value="1"> Quitarle el acceso</label>'),
      aviso: 'Guardado.', enviar: function (d) { d.activo = !d.quitar; return api('guardarMigTrabAcceso', d); }, listo: function () { cargar(); } });
  }
  function fEditar() {
    var e = h_.encargo;
    U.formulario({ titulo: 'Editar encargo', campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="160" value="' + e_(e.nombre) + '">') + U.campo('Para', '<select class="sx2-input" name="responsable_email">' + ops(e.responsable_email, e.responsable_email ? '' : 'Elegir') + '</select>') + U.campo('Plazo', '<input class="sx2-input" type="date" name="plazo" value="' + e_(e.plazo) + '">') + (e.marcados ? '' : '<label class="en-fx"><input type="checkbox" name="quitar" value="1"> Quitar este encargo</label>'),
      aviso: 'Guardado.', enviar: function (d) { d.encargo_id = e.encargo_id; return api('editarEncargo', d).then(function (r) { if (r && r.ok && d.quitar) { v_ = 'ini'; h_ = null; } return r; }); }, listo: function () { cargar(); } });
  }
  function fMas() {
    var id = h_.encargo.encargo_id, L = h_.encargo.tipo === 'L';
    U.formulario({ titulo: L ? 'Agregar un ítem' : 'Agregar a alguien que no está en el Excel', boton: 'Agregar', campos: (L ? '' : '<p class="en-t2">Queda como consulta: se preguntará si sigue trabajando.</p>') + U.campo(L ? 'Ítem' : 'Nombre completo', '<input class="sx2-input" name="nombre" maxlength="160">') + (L ? '' : U.campo('RUT', '<input class="sx2-input" name="rut" maxlength="14" placeholder="12.345.678-5">')),
      enviar: function (d) { d.encargo_id = id; return api('agregarFilaEncargo', d); }, listo: function (r) { h_ = r.data; if (L) { aq_ = r.data.nueva; fl_ = 'pen'; } else aviso('Agregada. Quedó como consulta y la respuesta llegará aquí.'); modo_ = ''; pintar(); ver(); } });
  }
  function csv(nombre, filas) {
    // Una celda que parte con = + - @ la ejecutaría Excel: se deja como texto.
    var c = function (x) { x = String(x === null || x === undefined ? '' : x); if (/^[=+\-@\t]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + filas.map(function (f) { return f.map(c).join(';'); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = nombre.replace(/[\\/:*?"<>|]+/g, ' ') + '.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function bajar() { hacer('exportarEncargo', { encargo_id: h_.encargo.encargo_id }).then(function (r) { if (r) { csv(r.nombre, [r.cabecera].concat(r.filas)); aviso('Descargado. Se abre con Excel y tiene datos personales: guárdalo en un lugar privado.'); } }); }
  function bajarRep() {
    var P = rep_.personas, f = function (t, g) { return [t].concat(P.map(g)); }, l = [f('Reporte de encargos', function (x) { return x.nombre; }), f('Encargos entregados', function (x) { return x.terminados; }), f('Entregados a tiempo', function (x) { return x.a_tiempo; }), f('Filas marcadas', function (x) { return x.filas; }), f('Minutos de trabajo', function (x) { return Math.round(x.seg / 60); }), f('Minutos promedio por encargo', function (x) { return x.seg_encargo === null ? '' : Math.round(x.seg_encargo / 60); }), f('Filas comprobadas', function (x) { return x.comprobadas; }), f('Bien a la primera', function (x) { return x.bien; }), f('Dudas', function (x) { return x.dudas; })];
    p_.cat.marcas.T.forEach(function (m, i) { l.push(f('Minutos por «' + m[1] + '»', function (x) { return d1(x.por_marca[i].seg); })); });
    l.push([], ['Dudas frecuentes', 'Cantidad']); rep_.dudas.forEach(function (d) { l.push([motivo(d.motivo)[1], d.n]); });
    l.push([], ['Encargo', 'Persona', 'Filas', 'Minutos']); rep_.encargos.forEach(function (e) { l.push([e.nombre, quien(e.responsable_email), e.total, Math.round(e.seg / 60)]); });
    var A1 = avances(), ln = function (t, l2, x) { return t.concat(RC.map(function (k) { return A1.suma(l2, k[0]); }), x); }, tt = RC.map(function (k) { return k[1]; });
    l = [['Avance por empresa al ' + f_(p_.hoy)], ['Empresa', 'Persona', 'Plazo'].concat(tt, 'Estado')].concat(A1.es.map(function (e) { return ln([e.nombre, quien(e.responsable_email), f_(e.plazo)], [e], EST[e.estado][0]); }), [ln(['Total', '', ''], A1.es, '')], [[]], [['Persona', 'Empresas', 'Cerradas'].concat(tt)], A1.gente.map(function (g) { return ln([g.nombre, g.l.length, g.c], g.l, ''); }), [[]], rep_.personas.some(function (x) { return x.filas; }) ? l : []);
    csv('Reporte de encargos ' + p_.hoy, l); aviso('Reporte descargado. Se abre con Excel.');
  }

  // --- Acciones -----------------------------------------------------------------------------------------------------------------------
  function copiar(t, msg) { var ok = function () { if (msg) aviso(msg); return true; }, no = function () { aviso('No se pudo copiar. Selecciónalo y usa Ctrl + C.', 'error'); return false; }; var n = (pip_ && pip_.document.hasFocus() ? pip_ : window).navigator; return n.clipboard ? n.clipboard.writeText(t).then(ok, no) : Promise.resolve(no()); }
  function nuevoEn() { var d = new Date(p_.hoy + 'T12:00:00Z'), n = 3; while (n) { d.setUTCDate(d.getUTCDate() + 1); if ([0, 6].indexOf(d.getUTCDay()) === -1) n -= 1; } return { tipo: 'T', items: [], previa: null, nombre: '', lista: '', para: '', plazo: d.toISOString().slice(0, 10) }; }
  var A = {
    v: function (d) { ir(d.v); }, abrir: function (d) { abrirEnc(d.id); }, fe: function (d) { fe_ = d.v; pintar(); var x = raiz_.querySelector('.en-filtros'); if (x && x.getBoundingClientRect().top > window.innerHeight - 160) x.scrollIntoView(); }, fl: function (d) { fl_ = d.v; modo_ = ''; pintar(); }, fila: function (d) { if (d.id !== aq_) { aq_ = d.id; modo_ = ''; pintar(); } }, ir: function (d) { aq_ = d.id; modo_ = ''; fl_ = ''; bus_ = ''; pintar(); ver(); },
    copia: function (d) { copiar(d.v, (d.t || 'Dato') + ' copiado.'); }, cel: function (d) { if (d.id !== aq_) return A.fila(d); copiar(d.v, 'Copiado: ' + d.v); }, mover: function (d) { mover(Number(d.v)); }, flota: function () { if (pip_) { cerrarFlota(); pintar(); } else abrirFlota(); }, rut: function (d) { copiar(d.v, 'RUT copiado: pégalo en GDE.'); }, m: function (d) { pedir(d.v); }, mot: function (d) { mot_ = d.v; pintar('#en-tx'); }, modo: function (d) { modo_ = d.v; pintar('#en-tx'); },
    ob: function (d) { var o = el_('en-ob'); o.value = o.value.trim() && o.value.indexOf(d.v) === -1 ? o.value.trim() + '. ' + d.v : d.v; anotar(o.value); o.focus(); },
    duda: function () { var t = el_('en-tx'); if (!t.value.trim()) return t.focus(); marcar([aq_], 'D', { duda: { motivo: mot_ === 'GDE' || mot_ === 'AV' ? 'OTRO' : mot_, texto: t.value.trim() } }); },
    sirve: function (d) { var r = p_.reglas.filter(function (x) { return x.regla_id === d.v; })[0], f = fila(aq_); f.obs = r.texto; modo_ = ''; anotar(r.texto); pintar(); aviso('Quedó en la observación. Ahora marca lo que hiciste.'); },
    fin: function () { var x = el_('en-ff').value, y = el_('en-fc').value; if (!x || !y) return aviso('Falta la fecha o la causal.', 'error'); marcar([aq_], 'F', { finiquito: { fecha: x, causal: y }, obs: 'Finiquito ' + f_(x) + ', causal ' + y }); },
    lote: function () { marcar(h_.filas.filter(function (f) { return !f.marca && f.gde && f.gde.basta; }).map(function (f) { return f.fila_id; }), 'R', { obs: 'Coincide con el listado de GDE' }); },
    obra: function (d) { hacer('mismaObraEncargo', { encargo_id: h_.encargo.encargo_id, excel: d.x, gde: d.y }).then(function (r) { if (r) { h_ = r; pintar(); } }); }, mas: fMas, guia: function () { U.drawer({ titulo: 'Qué hago si…', cuerpo: '<dl class="en-guia">' + GUIA.map(function (x) { return '<dt>' + e_(x[0]) + '</dt><dd>' + e_(x[1]) + '</dd>'; }).join('') + '</dl>' }); },
    sig: function () { cola_.then(function () { return cargar(); }).then(function () { var x = mios().filter(function (e) { return e.pendientes; })[0]; if (x) abrirEnc(x.encargo_id); else { aviso('No tienes más encargos por ahora.'); ir('ini'); } }); },
    entregar: function () { var e = h_.encargo; cola_.then(function () { return hacer('entregarEncargo', { encargo_id: e.encargo_id }, e.nombre + ' quedó entregada.'); }).then(function (r) { if (!r) return; if (!pip_) return ir('ini'); return cargar().then(function () { var x = mios().filter(function (y) { return y.pendientes; })[0]; if (x) return abrirEnc(x.encargo_id).then(function () { aviso(e.nombre + ' quedó entregada. Sigue ' + x.nombre + '.'); }); ir('ini'); }); }); },
    bien: function () { control({ bien: true }); }, error: function () { var t = el_('en-tx'); if (!t.value.trim()) return t.focus(); control({ bien: false, texto: t.value.trim() }); },
    dec: function (d) { var e = h_.encargo, go = function () { return hacer('decidirEncargo', { encargo_id: e.encargo_id, accion: d.v }, { DEVOLVER: 'Volvió a ' + corto(e.responsable_email) + '.', CERRAR: e.nombre + ' quedó cerrada.', REABRIR: 'Reabierta.' }[d.v]).then(function (r) { if (!r) return; if (d.v === 'DEVOLVER') ir('ini'); else { aq_ = null; fl_ = ''; cargar(); window.scrollTo(0, 0); } }); }; if (d.v !== 'REABRIR') return go(); U.confirmar({ titulo: '¿Reabrir ' + e.nombre + '?', texto: 'Vuelve a ' + corto(e.responsable_email) + ' y habrá que cerrarla de nuevo.', boton: 'Reabrir' }).then(function (si) { if (si) go(); }); },
    editar: fEditar, bajar: bajar, bajarRep: bajarRep, acceso: function (d) { fAcceso(d.v); }, meta: function () { U.formulario({ titulo: '¿Cuántas empresas son en total?', campos: U.campo('Total de empresas', '<input class="sx2-input" name="meta" inputmode="numeric" value="' + p_.meta + '">'), enviar: function (d) { return api('ajustarEncargos', d); }, listo: function () { cargar(); } }); }, traer: function () { hacer('traerAnteriorEncargos', {}, 'Listo: quedaron aquí con lo que ya se había revisado.').then(function (r) { if (r) cargar(); }); },
    nuevo: function () { nue_ = nuevoEn(); v_ = 'nue'; pintar(); window.scrollTo(0, 0); }, tipo: function (d) { nue_.tipo = d.v; pintar(); }, sacar: function (d) { nue_.items.splice(d.i, 1); previa(); }, acomodar: function (d) { nue_.items[d.i].acomodar = true; previa(); },
    parejo: function () { var c = {}, r = revisan(); nue_.items.forEach(function (x, i) { if (!nue_.previa[i].actualiza) x.responsable_email = ''; }); r.forEach(function (x) { c[x.usuario_email] = carga(x.usuario_email); }); nue_.items.map(function (x, i) { return [x, nue_.previa[i].filas, nue_.previa[i].actualiza]; }).filter(function (x) { return !x[2]; }).sort(function (x, y) { return y[1] - x[1]; }).forEach(function (x) { var q = Object.keys(c).sort(function (m, n) { return c[m] - c[n]; })[0]; x[0].responsable_email = q; c[q] += x[1]; }); pintar(); },
    crear: function () { var N = nue_; if (N.ocupado) return; N.ocupado = true; pintar(); hacer('crearEncargos', { tipo: N.tipo, plazo: N.plazo, confirmar: true, items: N.tipo === 'L' ? [{ nombre: N.nombre, texto: N.lista, responsable_email: N.para }] : N.items }).then(function (r) { N.ocupado = false; if (!r) return pintar(); aviso([r.creados ? pl(r.creados, 'encargo entregado', 'encargos entregados') : '', r.actualizados ? pl(r.actualizados, 'actualizado') : ''].filter(Boolean).join(' y ') + '.'); nue_ = null; ir('ini'); }); },
    doc: function (d) { fDocumento(d.id); }, pasos: function () { U.drawer({ titulo: sup() ? 'Cómo funciona' : 'Cómo se trabaja', cuerpo: pasos() }); }, sep: function (d) { sep_[d.id] = !sep_[d.id]; pintar(); }, varias: function (d) { varias(d.id); }, res: function (d) { responder(d.id, d.v === '1'); }, regla: function (d) { hacer('quitarReglaEncargo', { regla_id: d.v }, 'Ya no se sugiere.').then(function (r) { if (r) cargar(); }); }
  };
  function anotar(t) { var id = h_.encargo.encargo_id, fi = aq_; fila(fi).obs = t; clearTimeout(tn_); tn_ = setTimeout(function () { encolar(function () { return api('anotarEncargo', { encargo_id: id, fila_id: fi, obs: t }).then(function (r) { if (!r || !r.ok) mal(r); }); }); }, 500); }
  function escuchar(el) {
    if (el.getAttribute('data-en-ok')) return; el.setAttribute('data-en-ok', '1');
    el.addEventListener('click', function (ev) { var x = ev.target.closest('.js-en-nav'); if (x) return ir(x.getAttribute('data-id')); x = ev.target.closest('[data-en]'); if (x && !x.disabled) A[x.getAttribute('data-en')](Object.assign({}, x.dataset)); });
    el.addEventListener('input', function (ev) { var i = ev.target, k = i.getAttribute('data-ei'); if (k === 'bus') { bus_ = i.value; pintar('.en-bus'); } else if (k === 'ob') anotar(i.value); else if (k) { nue_[k] = i.value; var z = el.querySelector('[data-en=crear]'); z.disabled = !(nue_.nombre.trim() && nue_.lista.trim() && nue_.para); } });
    el.addEventListener('change', function (ev) {
      var i = ev.target, k = i.getAttribute('data-ec'), n = Number(i.getAttribute('data-i')); if (!k) return;
      if (k === 'fp') { fp_ = i.value; pintar(); } else if (k === 'plazo') nue_.plazo = i.value; else if (k === 'para') { nue_.para = i.value; pintar('[data-ec=para]'); } else if (k === 'resp') { nue_.items[n].responsable_email = i.value; pintar('[data-ec=resp][data-i="' + n + '"]'); } else if (k === 'nom') { nue_.items[n].nombre = i.value.trim(); previa(); } else if (k === 'arch') sumar(i.files); else if (k === 'wresp') { if (i.files[0]) leerRespuestas(i.files[0]); i.value = ''; } else if (k === 'desde' || k === 'hasta') { rango_[k] = i.value; cargarRep(); }
      else if (k === 'gde' && i.files[0]) leerHojas(i.files[0]).then(function (t) { return cola_.then(function () { return hacer('compararEncargo', { encargo_id: h_.encargo.encargo_id, texto: t.length ? t[0].texto : '' }); }); }, function (er) { aviso(er.message, 'error'); }).then(function (r) { if (!r) { i.value = ''; return; } h_ = r; aq_ = primera(); var s = r.resumen; aviso(s.coinciden + ' de ' + s.filas + ' coinciden con GDE.' + (s.nuevos ? ' ' + (s.nuevos === 1 ? 'Se agregó 1 persona que no está' : 'Se agregaron ' + s.nuevos + ' personas que no están') + ' en el Excel.' : '')); pintar(); });
    });
    ['dragover', 'drop'].forEach(function (t) { el.addEventListener(t, function (ev) { if (v_ !== 'nue' || !nue_ || nue_.tipo !== 'T' || !ev.dataTransfer || [].indexOf.call(ev.dataTransfer.types || [], 'Files') === -1) return; ev.preventDefault(); if (t === 'drop') sumar(ev.dataTransfer.files); }); });
    el.addEventListener('keydown', function (ev) { var i = ev.target; if (ev.key === 'Enter' && !ev.shiftKey) { if (i.id === 'en-tx') { ev.preventDefault(); return modo_ === 'MAL' ? A.error() : A.duda(); } if (i.classList.contains('en-resp')) { ev.preventDefault(); if (i.getAttribute('data-g')) return varias(i.getAttribute('data-g')); return responder(i.getAttribute('data-id')); } } });
  }
  window.addEventListener('resize', medir);
  document.addEventListener('keydown', teclas);
  function teclas(ev) {
    if (v_ !== 'hoja' || !h_ || !raiz_ || !raiz_.offsetParent || document.querySelector('.sx2-drawer, .sx2-dialogo') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape' && modo_) { modo_ = ''; return pintar(); }
    if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) || !(mia() || enControl() || (pip_ && consulta()))) return;
    var m = marcas(h_.encargo.tipo)[Number(ev.key) - 1];
    if (m && mia() && aq_ && !ev.repeat) { ev.preventDefault(); pedir(m[0]); } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); mover(ev.key === 'ArrowDown' ? 1 : -1); }
  }

  function abrir() {
    var c = document.getElementById('modulo-control_trabajadores'); if (!c) return;
    if (!c.querySelector('.en')) c.innerHTML = '<div class="sx2 dp"><div class="sx2-pagina"><div class="en"></div></div></div>';
    montar(c.querySelector('.en'), { entra: true });
  }
  function refrescar() { if (raiz_ && p_ && ctx_.entra && !enCola_ && !modo_ && v_ !== 'nue' && !document.querySelector('.sx2-drawer, .sx2-dialogo') && !escribiendo() && ![].some.call(raiz_.querySelectorAll('.en-resp'), function (x) { return x.value; })) cargar(); }
  window.SigsoEncargos = { montar: montar, abrir: abrir, refrescar: refrescar };
})();
