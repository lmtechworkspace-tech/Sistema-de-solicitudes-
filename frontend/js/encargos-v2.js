/**
 * encargos-v2.js — Encargos (26-12-2026). Reemplaza la pantalla «Dotación GDE».
 *
 * Quien revisa: sus encargos y una sola hoja donde marca, anota y pregunta sin cambiar de pantalla.
 * La supervisión: Empresas (avance de todo), Dudas y Reporte. Los permisos los decide backend/logica/encargos.js.
 * Vive en el menú (abrir) y dentro del Dpto. de Plataformas (montar).
 */
(function () {
  'use strict';

  var U = UIv2;
  var raiz_ = null, ctx_ = {}, p_ = null, h_ = null, rep_ = null, v_ = 'ini', aq_ = null, fl_ = 'pen', modo_ = '', mot_ = 'CONTRATO', bus_ = '', fe_ = '', fp_ = '', nue_ = null, rango_ = { desde: '', hasta: '' }, turno_ = 0, cola_ = Promise.resolve(), enCola_ = 0, notas_ = {}, tn_ = null, ant_ = '';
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
    ['El Excel dice «Sin ingreso»', 'Si en GDE está activa, consultar antes de cambiarla.'], ['Está en otro centro', 'Si es el mismo contrato, consultar el traslado. Si son dos contratos, falta cerrar uno y cargar el otro.'],
    ['Está finiquitada y vuelve a trabajar', 'No crear otra ficha. Usar «Activar personal» y cargar el contrato nuevo.'], ['Aparece dos veces en el Excel', 'Son dos contratos. Buscar ambos en «Historial» de GDE y marcar cada fila por separado.'],
    ['GDE dice que el RUT ya existe', 'No cambiar ningún número. Buscar por nombre y consultar.'], ['El plazo venció y sigue activa', 'Consultar si se renovó o terminó. Es urgente: si sigue trabajando, el contrato puede pasar a indefinido.'],
    ['El sueldo no coincide', 'Usar el del Excel. Si es menor que el de GDE, consultar antes.'], ['Está en GDE y no en el Excel', 'No tocarla. Agregarla a la lista y consultar.'], ['Me equivoqué al guardar en GDE', 'Detenerse, no intentar arreglarlo y avisar de inmediato.']];

  function api(accion, d) { return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) { return { ok: false, message: (e && e.message) || 'No se pudo conectar.' }; }); }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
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
  function nav() {
    if (!sup()) return '';
    var n = p_.dudas.filter(function (d) { return d.estado === 'ABIERTA'; }).length, a = v_ === 'dud' || v_ === 'rep' ? v_ : v_ === 'eq' ? '' : 'ini';
    return '<nav class="en-nav">' + U.segmento([{ id: 'ini', texto: 'Empresas' }, { id: 'dud', texto: 'Dudas' + (n ? ' (' + n + ')' : '') }, { id: 'rep', texto: 'Reporte' }], a, 'js-en-nav') + lk('Equipo', 'v', { v: 'eq' }) + '</nav>';
  }
  function pintar(foco) {
    if (!raiz_ || !p_) return;
    var h = !p_.yo.rol || v_ === 'eq' ? vEquipo() : v_ === 'hoja' && h_ ? vHoja() : v_ === 'nue' && nue_ ? vNuevo() : v_ === 'dud' && sup() ? vDudas() : v_ === 'rep' && sup() ? vReporte() : sup() ? vSup() : vMio();
    var clave = v_ + (h_ ? h_.encargo.encargo_id : ''); raiz_.classList.toggle('en--quieto', clave === ant_); ant_ = clave;
    raiz_.innerHTML = (p_.yo.rol ? nav() : '') + h;
    U.animar(raiz_);
    var x = foco && raiz_.querySelector(foco); if (x) { x.focus({ preventScroll: true }); if (x.setSelectionRange && /text|search/.test(x.type)) x.setSelectionRange(x.value.length, x.value.length); }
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
  function destacado(s) {
    var t = s.estado === 'DEVUELTO' ? 'Hay algo que corregir' : s.respondidas ? (s.respondidas === 1 ? 'Ya respondieron tu duda' : 'Te respondieron ' + s.respondidas + ' dudas') : s.estado === 'COMPLETO' ? 'Está completa: entrégala' : 'Sigue con';
    return '<section class="en-sig"><div class="en-sp"><div><p>' + t + '</p><h2>' + e_(s.nombre) + '</h2></div>' + b(s.marcados ? 'Continuar' : 'Empezar', 'abrir', { datos: { id: s.encargo_id }, variante: 'primario' }) + '</div>' + tira(s.tira, { txt: s.marcados + ' de ' + s.total + ' marcados' }) + '<p class="en-num">' + s.marcados + ' de ' + s.total + ' marcados · plazo ' + dm(s.plazo) + (s.atrasado ? ' (atrasada)' : '') + '</p></section>';
  }
  function vMio() {
    var act = mios(), s = act.filter(function (e) { return e.estado !== 'ESPERANDO'; })[0], ot = act.filter(function (e) { return e !== s; }), ce = p_.encargos.filter(function (e) { return e.entregado_en || e.cerrado_en; }).sort(function (x, y) { return (y.entregado_en || '').localeCompare(x.entregado_en || ''); }), m = p_.mio;
    return cab('Hola, ' + String(p_.yo.nombre).split(' ')[0], act.length ? 'Tienes ' + pl(act.length, 'encargo') + ' por terminar.' : 'No tienes encargos pendientes.') + (s ? destacado(s) : '') +
      (ot.length ? '<section><h2 class="en-h2">' + (s ? 'Después' : 'Esperando respuesta') + '</h2><div class="en-caja">' + ot.map(fEnc).join('') + '</div></section>' : '') +
      '<section class="en-cif"><div><b>' + m.hoy + '</b>marcados hoy</div><div><b>' + ce.length + '</b>encargos entregados</div><div><b>' + (m.hoy ? d1(m.seg / m.hoy) : '0') + '</b>minutos por fila hoy</div></section>' +
      (ce.length ? '<section><h2 class="en-h2">Entregados</h2><div class="en-caja">' + ce.map(fEnc).join('') + '</div></section>' : '');
  }
  function vSup() {
    var T = p_.encargos.filter(function (e) { return e.tipo === 'T'; }), ce = T.filter(function (e) { return e.cerrado_en; }).length, meta = Math.max(p_.meta, T.length), pr = p_.encargos.filter(function (e) { return e.estado === 'POR_REVISAR'; }).length, du = p_.dudas.filter(function (d) { return d.estado === 'ABIERTA'; }).length, mia = mios()[0];
    var acc = b('Entregar Excel', 'nuevo', { variante: 'primario', icono: 'subir' });
    if (!p_.encargos.length) return cab('Encargos', 'Reparte los Excel y sigue el avance desde aquí.', acc) + traer() + (p_.equipo.length < 2 ? nada('Falta el equipo', 'Agrega a quienes van a revisar en «Equipo». Después entrega el primer Excel.', 'equipo') : nada('Todavía no hay encargos', 'Suelta los Excel del correo, elige a quién va cada uno y entrega.', 'subir'));
    var o = { CERRADO: 0, POR_REVISAR: 1, SIN_EMPEZAR: 3, SIN_ASIGNAR: 3 }, g = T.map(function (e) { return { n: e.nombre, k: o[e.estado] === undefined ? 2 : o[e.estado] }; }).sort(function (x, y) { return x.k - y.k; }), cl = ['ok', 'co', 'in', 'fi'], cu = '';
    for (var i = 0; i < Math.min(meta, 400); i++) cu += '<i class="en-' + (g[i] ? cl[g[i].k] : 'nada') + '" title="' + e_(g[i] ? g[i].n : 'Falta el Excel') + '"></i>';
    var es = p_.encargos.filter(function (e) { return (!fp_ || e.responsable_email === fp_) && (!fe_ || (fe_ === 'act' ? !e.cerrado_en : fe_ === 'rev' ? e.estado === 'POR_REVISAR' : fe_ === 'atr' ? e.atrasado : !!e.cerrado_en)) && (!bus_ || e.nombre.toLowerCase().indexOf(bus_.toLowerCase()) !== -1); })
      .sort(function (x, y) { return (!!x.cerrado_en) - (!!y.cerrado_en) || (y.estado === 'POR_REVISAR') - (x.estado === 'POR_REVISAR') || (x.plazo || '9').localeCompare(y.plazo || '9'); });
    var atr = p_.encargos.filter(function (e) { return e.atrasado; }).length;
    return cab(ce + ' de ' + meta + ' empresas cerradas', T.length + ' con Excel recibido. ' + (meta > T.length ? 'Faltan los Excel de ' + (meta - T.length) + '. ' : '') + lk('Cambiar el total', 'meta'), acc) + traer() +
      '<div><span class="en-tira en-tira--m" role="img" aria-label="' + ce + ' cerradas de ' + meta + '">' + cu + '</span><div class="en-ley">' + [['ok', 'Cerrada'], ['co', 'Por revisar'], ['in', 'En curso'], ['fi', 'Sin empezar'], ['nada', 'Falta el Excel']].map(function (x) { return '<span><i class="en-' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div></div>' + (mia ? destacado(mia) : '') +
      '<section class="en-cif"><button type="button" data-en="v" data-v="dud"><b>' + du + '</b>' + (du === 1 ? 'duda' : 'dudas') + ' por responder</button><button type="button" data-en="fe" data-v="rev"><b>' + pr + '</b>por revisar y cerrar</button><button type="button" data-en="fe" data-v="atr"><b>' + atr + '</b>con el plazo vencido</button></section>' +
      '<section><div class="en-sp en-filtros"><div class="sx2-chips">' + [['', 'Todas'], ['act', 'Abiertas'], ['rev', 'Por revisar'], ['atr', 'Atrasadas'], ['cer', 'Cerradas']].map(function (x) { return chip(x[1], 'fe', x[0], fe_ === x[0]); }).join('') + '</div><div class="en-fx"><select class="sx2-input" data-ec="fp" aria-label="Persona"><option value="">Todo el equipo</option>' + ops(fp_) + '</select>' + buscar('Buscar empresa') + '</div></div><div class="en-caja">' + (es.map(fEnc).join('') || '<p class="en-pad en-t2">No hay encargos con ese filtro.</p>') + '</div></section>';
  }
  function traer() { return p_.anterior ? '<div class="en-avi en-k-in"><span><b>Hay ' + pl(p_.anterior, 'empresa') + ' en el control anterior.</b> Puedes traerlas con lo que ya se revisó.</span>' + b('Traerlas', 'traer', {}) + '</div>' : ''; }
  function ops(sel, vacio) { return (vacio ? '<option value="">' + vacio + '</option>' : '') + p_.equipo.map(function (x) { return '<option value="' + e_(x.usuario_email) + '"' + (x.usuario_email === sel ? ' selected' : '') + '>' + e_(x.nombre) + '</option>'; }).join(''); }
  function buscar(ph) { return '<input type="search" class="sx2-input en-bus" data-ei="bus" placeholder="' + ph + '" aria-label="' + ph + '" value="' + e_(bus_) + '">'; }

  // --- La hoja -----------------------------------------------------------------------------------------------
  function fila(id) { return h_.filas.filter(function (f) { return f.fila_id === id; })[0]; }
  function mia() { var e = h_.encargo; return e.responsable_email === p_.yo.email && !e.entregado_en && !e.cerrado_en; }
  function enControl() { return sup() && h_.encargo.estado === 'POR_REVISAR'; }
  function urgencia(f) { return f.corregir ? 0 : f.respondida ? 1 : 2; }
  function visibles() {
    var m = h_.encargo.muestra, q = bus_.toLowerCase(), l = h_.filas.filter(function (f) {
      return (fl_ === 'mu' ? m.indexOf(f.fila_id) !== -1 : fl_ === 'pen' ? f.pendiente || f.fila_id === aq_ : fl_ ? f.marca === fl_ : true) && (!q || (f.nombre + ' ' + (f.datos.rut || '') + '-' + (f.datos.dv || '')).toLowerCase().indexOf(q) !== -1); });
    return fl_ === 'pen' ? l.sort(function (x, y) { return urgencia(x) - urgencia(y) || x.orden - y.orden; }) : l;
  }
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
    var fs = visibles(), cols = (L ? ['Ítem', 'Detalle'] : ['Trabajador', 'Centro y cargo', 'Contrato', 'Término', 'Sueldo']).concat(['Marca', 'Observación']);
    return '<div>' + lk(sup() ? 'Volver a Empresas' : 'Volver a mis encargos', 'v', { v: 'ini' }) + cab(e.nombre, (sup() ? e_(corto(e.responsable_email) || 'Sin asignar') + ' · ' : '') + 'plazo ' + dm(e.plazo) + ' · ' + hm(e.seg) + ' de trabajo',
      (pu && !L ? '<label class="sx2-boton sx2-boton--secundario en-arch">' + U.ico('subir', 16) + (e.cruce_en ? 'Actualizar listado de GDE' : 'Subir listado de GDE') + '<input type="file" accept=".xlsx,.csv,.txt" data-ec="gde"></label>' : '') + (sup() && !e.cerrado_en && (h_.filas.some(function (f) { return f.fuera && !L; }) || dud) ? b('Documento de consultas', 'doc', { datos: { id: e.encargo_id } }) : '') + (sup() && !e.cerrado_en ? b('Editar', 'editar', { icono: 'editar' }) : '') + (sup() && e.cerrado_en ? b('Reabrir', 'dec', { datos: { v: 'REABRIR' } }) : '') + b('Descargar', 'bajar', { icono: 'descargar' })) + '</div>' +
      '<div>' + tira(h_.filas.map(function (f) { return f.corregir ? 'X' : f.marca || '-'; }).join(''), { g: 1, txt: (h_.filas.length - (n['-'] || 0)) + ' de ' + h_.filas.length + ' marcados' }) + '<div class="en-ley">' + marcas(e.tipo).concat([['-', 'Pendiente']]).map(function (x) { return '<span><i class="en-' + (KL[x[0]] || 'nada') + '"></i>' + x[1] + ' ' + (n[x[0]] || 0) + '</span>'; }).join('') + '</div></div>' + av + (e.cerrado_en ? vActa(e, n) : '') +
      '<section><div class="en-sp en-filtros"><div class="sx2-chips">' + (ct ? chip('Muestra', 'fl', 'mu', fl_ === 'mu', e.muestra.length) : '') + (pend ? chip('Pendientes', 'fl', 'pen', fl_ === 'pen', pend) : '') + chip('Todos', 'fl', '', fl_ === '', h_.filas.length) + marcas(e.tipo).filter(function (x) { return n[x[0]]; }).map(function (x) { return chip(x[1], 'fl', x[0], fl_ === x[0], n[x[0]]); }).join('') + (res ? mk(pl(res, 'respuesta nueva', 'respuestas nuevas'), 'in') : '') + '</div><div class="en-fx">' + lk('Qué hago si…', 'guia') + (pu ? lk(L ? 'Agregar un ítem' : 'Agregar a alguien que no está en el Excel', 'mas') : '') + buscar(L ? 'Buscar' : 'Buscar nombre o RUT') + '</div></div>' +
      '<div class="en-caja en-sc"><table class="en-hoja"><thead><tr>' + cols.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + (fs.map(function (f) { return rFila(f, L, pu, ct, cols.length); }).join('') || '<tr><td colspan="' + cols.length + '" class="en-t2">Nada con ese filtro.</td></tr>') + '</tbody></table></div>' +
      (pu ? '<p class="en-t2 en-tec">Teclas: 1 a ' + marcas(e.tipo).length + ' marcan, ↑ y ↓ cambian de fila. Todo se guarda solo.</p>' : '') + '</section>';
  }
  function franja(k, t, x, btn) { return '<div class="en-avi en-k-' + k + '"><span><b>' + e_(t) + '</b> ' + e_(x) + '</span>' + btn + '</div>'; }
  var DIF = { rut: 'nombre', nombre: 'nombre', estado: 'fq', finiquito: 'fq', causal: 'fq', plazo: 'fq', fecha: 'con', centro: 'cc', cargo: 'car', sueldo: 'su' };
  /** Lo del Excel que no cabe en la tabla. Un clic copia el dato para pegarlo en GDE. */
  function ficha(f) {
    var p = f.datos, N = { nac: 'Fecha de nacimiento', afp: 'AFP', sal: 'Salud' }, mas = {}; (p.mas || []).forEach(function (x) { mas[x[0]] = x[1]; });
    var c = h_.encargo.columnas; if (!c.length) c = Object.keys(N).filter(function (k) { return p[k]; });
    if (f.fuera || !c.length) return '';
    return '<dl class="en-ficha">' + c.map(function (k) { var v = N[k] ? f_(p[k]) : mas[k]; return '<div><dt>' + e_(N[k] || k) + '</dt><dd>' + (v ? '<button type="button" data-en="copia" data-v="' + e_(v) + '" title="Copiar">' + e_(v) + '</button>' : '<span class="' + (N[k] ? 'en-dif' : 'en-t2') + '">' + (N[k] ? 'Falta en el Excel' : 'Vacío') + '</span>') + '</dd></div>'; }).join('') + '</dl>';
  }
  function rFila(f, L, pu, ct, nc) {
    var a = f.fila_id === aq_, p = f.datos, g = f.gde, e = h_.encargo;
    function dif(c) { return !g ? '' : g.dif.filter(function (d) { return DIF[d.id] === c; }).map(function (d) { return '<span class="en-dif">GDE: ' + e_(d.id === 'sueldo' && Number(d.gde) ? '$' + Number(d.gde).toLocaleString('es-CL') : f_(d.gde) || 'vacío') + '</span>'; }).join(''); }
    var ter = /^\d{4}-/.test(p.fq || '') ? f_(p.fq) + (p.cau ? '<span class="en-t2">' + e_(p.cau) + '</span>' : '') : e_(p.fq || p.estado || 'Activo') + (p.fin ? '<span class="en-t2">' + (/^indef/i.test(p.fin) ? 'indefinido' : 'plazo ' + e_(f_(p.fin))) + '</span>' : '');
    var ob = f.corregir ? '<span class="en-mal">Corregir: ' + e_(f.corregir) + '</span>' + (f.obs ? '<br>' + e_(f.obs) : '') : f.duda && f.marca === 'D' ? e_(f.duda.texto) + (f.duda.respuesta ? '<br><b>Respuesta: ' + e_(f.duda.respuesta) + '</b>' : '<span class="en-t2">' + (f.duda.estado === 'CONSULTADA' ? 'Consultada a Administración' : 'La tiene la supervisión') + '</span>') : (ct && f.pedido ? '<span class="en-t2">Pediste corregir: ' + e_(f.pedido) + '</span>' : '') + e_(f.obs);
    var ctl = f.control ? ' ' + mk(f.control === 'BIEN' ? 'Comprobada' : 'Con error', f.control === 'BIEN' ? 'ok' : 're') : '';
    var h = '<tr class="en-f' + (a ? ' es-aqui' : '') + (f.marca && !f.pendiente ? ' es-lista' : '') + '" data-en="fila" data-id="' + f.fila_id + '"><td><b>' + e_(f.nombre) + '</b>' + (p.rut ? '<button type="button" class="en-rut" data-en="rut" data-v="' + e_(p.rut + '-' + p.dv) + '" title="Copiar RUT">' + e_(p.rut + '-' + p.dv) + '</button>' : '') + dif('nombre') + (f.fuera && !L ? mk('No está en el Excel', 'va') : '') + (g && g.r === 'NO_ESTA' ? mk('No está en GDE', 'du') : g && g.r === 'FALTA_CONTRATO' ? mk('Este contrato no está en GDE', 'du') : '') + '</td>' +
      (L ? '<td data-l="Detalle">' + e_(p.det || '') + '</td>' : '<td data-l="Centro">' + e_(p.cc || '') + dif('cc') + '<span class="en-t2">' + e_(p.car || '') + '</span>' + dif('car') + '</td><td data-l="Contrato" class="en-num">' + e_(f_(p.con)) + dif('con') + '</td><td data-l="Término" class="en-num">' + ter + dif('fq') + '</td><td data-l="Sueldo" class="en-num">' + (Number(p.su) ? '$' + Number(p.su).toLocaleString('es-CL') : '') + dif('su') + '</td>') +
      '<td>' + (f.respondida ? mk('Respondida', 'in') : f.marca ? mk(marca(e.tipo, f.marca), KL[f.marca]) : '<span class="en-t2">Pendiente</span>') + ctl + '</td><td class="en-ob">' + ob + '</td></tr>';
    if (!a) return h;
    var fi = L ? '' : ficha(f); if (!pu && !ct) return h + (fi ? '<tr class="en-acc"><td colspan="' + nc + '">' + fi + '</td></tr>' : '');
    if (ct) return h + '<tr class="en-acc"><td colspan="' + nc + '">' + fi + '<div class="en-marcas"><button type="button" class="en-b-ok" data-en="bien">Está bien</button><button type="button" class="en-b-re" data-en="modo" data-v="MAL">Tiene un error</button></div>' + (modo_ === 'MAL' ? '<div class="en-sub2">' + U.campo('¿Qué hay que corregir?', '<input class="sx2-input" id="en-tx" maxlength="1000" placeholder="Por ejemplo: el sueldo quedó con el valor antiguo">') + '<div>' + b('Guardar', 'error', { variante: 'primario' }) + '</div></div>' : '') + '</td></tr>';
    var on = modo_ || (f.pendiente ? '' : f.marca);
    return h + '<tr class="en-acc"><td colspan="' + nc + '">' + fi + (g && g.regla && !f.marca ? '<p class="en-pista">' + e_(g.regla) + '</p>' : '') + '<div class="en-marcas">' + marcas(e.tipo).map(function (x, i) { return '<button type="button" class="en-b-' + KL[x[0]] + (on === x[0] ? ' es-on' : '') + '" data-en="m" data-v="' + x[0] + '"><kbd>' + (i + 1) + '</kbd>' + x[1] + '</button>'; }).join('') + '</div>' +
      (modo_ === 'D' ? cDuda(f, L) : modo_ === 'F' ? '<div class="en-sub2"><b>El Excel no trae el término completo. ¿Con qué fecha y causal quedó en GDE?</b><div class="en-fx en-fx--f">' + U.campo('Fecha', '<input class="sx2-input" type="date" id="en-ff" value="' + e_(/^\d{4}-/.test(p.fq || '') ? p.fq : '') + '">') + U.campo('Causal', '<select class="sx2-input" id="en-fc"><option value="">Elegir</option>' + CAUSALES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>') + b('Guardar', 'fin', { variante: 'primario' }) + '</div></div>' :
        f.marca === 'D' && !f.respondida ? '' : '<div class="en-fx en-nota"><input class="sx2-input" id="en-ob" data-ei="ob" maxlength="1000" value="' + e_(f.obs) + '" placeholder="Observación (opcional)" aria-label="Observación">' + (L ? '' : CORTAS.map(function (t) { return '<button type="button" class="sx2-chip" data-en="ob" data-v="' + e_(t) + '">' + e_(t) + '</button>'; }).join('')) + '</div>') + '</td></tr>';
  }
  function cDuda(f, L) {
    var rs = L ? [] : p_.reglas.filter(function (r) { return r.motivo === mot_; }), t = f.marca === 'D' && f.duda && !f.duda.respuesta ? f.duda.texto : mot_ === 'GDE' ? f.gde.pregunta : L ? '' : motivo(mot_)[2];
    return '<div class="en-sub2">' + (L ? '' : '<div class="sx2-chips">' + (f.gde && f.gde.pregunta ? chip('Según el listado de GDE', 'mot', 'GDE', mot_ === 'GDE') : '') + p_.cat.motivos.map(function (x) { return chip(x[1], 'mot', x[0], mot_ === x[0]); }).join('') + '</div>') + rs.map(function (r) { return '<div class="en-avi en-k-ok"><span><b>Esto ya tiene respuesta:</b> ' + e_(r.texto) + '</span>' + b('Me sirve', 'sirve', { datos: { v: r.regla_id } }) + '</div>'; }).join('') +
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
  function escribiendo() { var a = document.activeElement; return !!a && !!raiz_ && raiz_.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName); }
  function marcar(ids, m, mas) {
    var id = h_.encargo.encargo_id, uno = ids.length === 1 ? fila(ids[0]) : null, d = Object.assign({ encargo_id: id, filas: ids, marca: m }, mas || {}), ob = uno && document.getElementById('en-ob');
    if (ob && d.obs === undefined) d.obs = ob.value; clearTimeout(tn_);
    ids.forEach(function (x) { var f = fila(x); f.marca = m; f.pendiente = false; f.respondida = false; f.corregir = ''; if (m !== 'D' && d.obs !== undefined) f.obs = d.obs; if (m === 'D') f.duda = Object.assign({ estado: 'ABIERTA', respuesta: '' }, d.duda); });
    var i = uno ? h_.filas.indexOf(uno) : -1, sg = h_.filas.slice(i + 1).filter(function (f) { return f.pendiente; })[0]; aq_ = sg ? sg.fila_id : primera(); modo_ = '';
    if (document.activeElement) document.activeElement.blur(); pintar(); ver();
    encolar(function () { return api('marcarEncargo', d).then(function (r) { var ev = r && r.ok && r.data.eventos; return Promise.resolve(llegar(id, r)).then(function () { if (ev) deshacer(id, ev, uno ? uno.nombre + ': ' + marca(h_ ? h_.encargo.tipo : 'T', m) : ids.length + ' marcados'); }); }); });
  }
  /** El aviso con «Deshacer» vive fuera de la pantalla para no perderse al redibujar. */
  function deshacer(id, ev, txt) {
    var a = document.querySelector('.en-des'); if (a) a.remove(); if (v_ !== 'hoja') return;
    a = document.createElement('div'); a.className = 'en-des sx2'; a.setAttribute('role', 'status'); a.innerHTML = '<span>' + e_(txt) + '</span><button type="button">Deshacer</button>'; document.body.appendChild(a);
    var t = setTimeout(function () { a.remove(); }, 6000);
    a.querySelector('button').addEventListener('click', function () { clearTimeout(t); a.remove(); encolar(function () { return api('deshacerEncargo', { encargo_id: id, eventos: ev }).then(function (r) { if (!r || !r.ok) return mal(r); if (h_ && h_.encargo.encargo_id === id) { h_ = r.data; aq_ = primera(); var f = h_.filas.filter(function (x) { return x.pendiente; }); if (f.length && !fila(aq_)) aq_ = f[0].fila_id; modo_ = ''; pintar(); ver(); } }); }); });
  }
  function ver() { var x = raiz_.querySelector('.en-acc') || raiz_.querySelector('.en-f.es-aqui'); if (!x) return; var r = x.getBoundingClientRect(); if (r.bottom > window.innerHeight - 90 || r.top < 140) x.scrollIntoView({ block: 'center' }); }
  function pedir(m) {
    var f = fila(aq_); if (!f) return; var p = f.datos;
    if (m === 'D') { modo_ = 'D'; if (h_.encargo.tipo === 'L') mot_ = 'OTRO'; else mot_ = f.gde && f.gde.pregunta ? 'GDE' : f.duda && f.marca === 'D' && !f.respondida ? f.duda.motivo : 'CONTRATO'; pintar('#en-tx'); return ver(); }
    if (m === 'F' && h_.encargo.tipo === 'T' && !(/^\d{4}-/.test(p.fq || '') && p.cau)) { modo_ = 'F'; pintar('#en-ff'); if (p.cau) { var s = document.getElementById('en-fc'); if (![].some.call(s.options, function (o) { return o.value === p.cau; })) s.add(new Option(p.cau, p.cau)); s.value = p.cau; } return ver(); }
    marcar([aq_], m);
  }
  function abrirEnc(id) {
    return api('getEncargo', { encargo_id: id, abre: true }).then(function (r) {
      if (!r || !r.ok) return mal(r);
      h_ = r.data; v_ = 'hoja'; modo_ = ''; bus_ = ''; fl_ = enControl() ? 'mu' : mia() ? 'pen' : ''; aq_ = enControl() ? (porMirar()[0] || {}).fila_id || null : mia() ? primera() : null; pintar(); window.scrollTo(0, 0);
    });
  }
  function ir(v) { v_ = v; h_ = null; modo_ = ''; bus_ = ''; var a = document.querySelector('.en-des'); if (a) a.remove(); pintar(); window.scrollTo(0, 0); if (v === 'rep') cargarRep(); return cola_.then(function () { return cargar(); }); }
  function control(d) { var x = { encargo_id: h_.encargo.encargo_id, fila_id: aq_ }; return hacer('controlarFilaEncargo', Object.assign(x, d)).then(function (r) { if (!r) return; h_ = r; modo_ = ''; aq_ = (porMirar()[0] || {}).fila_id || null; pintar(); if (aq_) ver(); else window.scrollTo(0, 0); }); }

  // --- Entregar ---------------------------------------------------------------------------------------------------------
  function leerHojas(a) {
    if (/\.xlsx$/i.test(a.name)) {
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
    var l = [].slice.call(files || []); if (!l.length) return;
    return Promise.all(l.map(function (a) { return leerHojas(a).then(function (t) { return t.map(function (x) { return { nombre: t.length > 1 ? x.hoja : limpio(a.name), archivo: a.name, texto: x.texto, responsable_email: '' }; }); }, function (er) { aviso(er.message, 'error'); return []; }); })).then(function (r) { r.forEach(function (x) { if (x.length > 1) aviso('«' + x[0].archivo + '» trae ' + x.length + ' hojas: quedó un encargo por cada una. Quita las que no van.'); nue_.items = nue_.items.concat(x); }); return previa(); });
  }
  function previa() {
    if (!nue_.items.length) { nue_.previa = null; pintar(); return; }
    return api('crearEncargos', { tipo: 'T', items: nue_.items }).then(function (r) { if (!r || !r.ok) return mal(r); nue_.previa = r.data.items; pintar(); });
  }
  function carga(em) { return p_.encargos.reduce(function (n, e) { return n + (e.responsable_email === em && !e.entregado_en && !e.cerrado_en ? e.pendientes : 0); }, 0) + (nue_.tipo === 'T' ? nue_.items.reduce(function (n, x, i) { return n + (x.responsable_email === em && nue_.previa && nue_.previa[i] ? nue_.previa[i].filas - nue_.previa[i].traen : 0); }, 0) : 0); }
  function revisan() { var r = p_.equipo.filter(function (x) { return x.rol !== 'SUPERVISOR'; }); return r.length ? r : p_.equipo; }
  function vNuevo() {
    var N = nue_, pv = N.previa || [], ok = N.tipo === 'L' ? N.nombre.trim() && N.lista.trim() && N.para : N.items.length && N.previa && N.items.every(function (x, i) { return x.responsable_email && pv[i] && !pv[i].problema; });
    var pie = U.campo('Plazo', '<input class="sx2-input" type="date" data-ec="plazo" min="' + p_.hoy + '" value="' + e_(N.plazo) + '">') + b('Entregar', 'crear', { variante: 'primario', deshabilitado: !ok || N.ocupado });
    var h = lk('Volver a Empresas', 'v', { v: 'ini' }) + cab('Entregar un encargo') + '<div class="sx2-chips">' + chip('Revisión de trabajadores', 'tipo', 'T', N.tipo === 'T') + chip('Otra tarea con lista', 'tipo', 'L', N.tipo === 'L') + '</div>';
    if (N.tipo === 'L') return h + '<section class="sx2-card en-form">' + U.campo('Nombre de la tarea', '<input class="sx2-input" data-ei="nombre" maxlength="160" value="' + e_(N.nombre) + '" placeholder="Por ejemplo: Revisar contratos sin firma">') + U.campo('Lista, un ítem por línea', '<textarea class="sx2-input" rows="7" id="en-lista" data-ei="lista" placeholder="Pega aquí una o más columnas de Excel">' + e_(N.lista) + '</textarea>', 'La primera columna es el ítem; lo demás queda como detalle. Se marca con Listo, No aplica o Consultar.') + '<div class="en-fx en-fx--f">' + U.campo('Para', '<select class="sx2-input" data-ec="para">' + ops(N.para, 'Elegir') + '</select>') + pie + '</div></section>';
    var arch = '<label class="sx2-boton sx2-boton--' + (N.items.length ? 'secundario' : 'primario') + ' en-arch">' + (N.items.length ? 'Agregar más' : 'Elegir archivos') + '<input type="file" multiple accept=".xlsx,.csv" data-ec="arch"></label>';
    if (!N.items.length) return h + '<div class="en-sol js-en-sol">' + U.ico('subir', 28) + '<h2 class="en-h2">Suelta aquí todos los Excel del correo</h2><p class="en-t2">Un archivo por empresa. SIGSO toma el nombre del archivo y cuenta los trabajadores.</p>' + arch + '</div>';
    return h + '<section class="en-caja js-en-sol">' + N.items.map(function (x, i) {
      var v = pv[i] || { filas: 0, avisos: [], problema: '' };
      return '<div class="en-item"><div><input class="sx2-input" data-ec="nom" data-i="' + i + '" value="' + e_(x.nombre) + '" maxlength="160" aria-label="Nombre de la empresa">' + (v.problema ? '<p class="en-mal">' + e_(v.problema) + '</p>' : '') + (v.corrido && v.problema ? b('Acomodar los títulos', 'acomodar', { sm: true, datos: { i: i } }) : '') + (v.traen ? '<p class="en-t2">Trae ' + pl(v.traen, 'fila ya marcada', 'filas ya marcadas') + ': se conservan.</p>' : '') +
        (v.columnas && v.columnas.length && !v.problema ? '<details class="en-avisos"><summary>Se cargan ' + v.columnas.length + ' columnas</summary><p class="en-lis">' + e_(v.columnas.join(', ')) + '</p></details>' : '') + (v.avisos.length && !v.problema ? '<details class="en-avisos"><summary>' + e_(v.avisos.map(function (a) { return a.texto; }).join(' · ')) + '</summary><ul class="en-lis">' + v.avisos.map(function (a) { return '<li><b>' + e_(a.texto) + (a.personas.length ? ':' : '') + '</b> ' + e_(a.personas.join(', ')) + '</li>'; }).join('') + '</ul></details>' : '') + '</div><span class="en-num">' + (v.filas ? pl(v.filas, 'trabajador', 'trabajadores') : '') + '</span><select class="sx2-input" data-ec="resp" data-i="' + i + '" aria-label="Para quién es ' + e_(x.nombre) + '">' + ops(x.responsable_email, 'Elegir') + '</select>' + U.boton({ icono: 'equis', soloIcono: true, sm: true, variante: 'fantasma', titulo: 'Quitar ' + x.nombre, datos: { en: 'sacar', i: i } }) + '</div>';
    }).join('') + '</section><div class="en-sp"><div class="en-fx">' + arch + b('Repartir parejo', 'parejo', {}) + '<span class="en-t2 en-num">Quedarían con: ' + revisan().map(function (x) { return e_(x.nombre.split(' ')[0]) + ' ' + carga(x.usuario_email); }).join(', ') + ' por marcar.</span></div><div class="en-fx en-fx--f">' + pie + '</div></div>';
  }

  // --- Dudas ----------------------------------------------------------------------------------------------------------------
  /** Una sola salida hacia afuera: las dudas y quienes están en GDE sin venir en el Excel, por empresa. */
  function paraEnviar() { return p_.encargos.map(function (e) { var d = p_.dudas.filter(function (x) { return x.encargo_id === e.encargo_id; }); return { e: e, d: d.length, n: d.filter(function (x) { return x.estado === 'ABIERTA'; }).length }; }).filter(function (x) { return !x.e.cerrado_en && (x.d || x.e.fuera); }); }
  function fDocumento(solo) {
    var l = paraEnviar(); if (!l.length) return aviso('No hay dudas abiertas ni personas fuera del Excel.');
    var marca = function (x) { return solo ? x.e.encargo_id === solo : x.n || (x.e.fuera && !x.e.enviado_en); }, texto = '';
    U.formulario({ titulo: 'Documento para Administración', boton: 'Generar', ocupado: 'Generando…', campos: '<p class="en-t2">Trae, por empresa, las dudas sin respuesta y quienes están en GDE sin venir en el Excel, con una columna para responder.</p><fieldset class="en-elige"><legend>Empresas</legend>' + l.map(function (x) { return '<label><input type="checkbox" class="js-en-doc" value="' + x.e.encargo_id + '"' + (marca(x) ? ' checked' : '') + '><span><b>' + e_(x.e.nombre) + '</b><span class="en-t2">' + [x.d ? pl(x.d, 'duda') : '', x.e.fuera ? x.e.fuera + ' en GDE y no en el Excel' : ''].filter(Boolean).join(' · ') + (x.e.enviado_en ? ' · ya generado el ' + dm(x.e.enviado_en.slice(0, 10)) : '') + '</span></span></label>'; }).join('') + '</fieldset>' +
      U.campo('Formato', '<select class="sx2-input" name="formato"><option value="WORD">Word para adjuntar</option><option value="TEXTO">Texto para pegar en el correo</option></select>') + '<label class="en-fx"><input type="checkbox" name="consultar" value="1" checked> Marcar como consultadas</label>',
      enviar: function (d, form) { d.encargos = [].map.call(form.querySelectorAll('.js-en-doc:checked'), function (x) { return x.value; }); return api('documentoEncargo', d); },
      listo: function (r) { r = r.data; cargar(); if (r.texto) { copiar(r.texto).then(function (ok) { if (ok) aviso('Texto copiado: pégalo en tu correo.'); else U.drawer({ titulo: 'Texto para el correo', cuerpo: '<textarea class="sx2-input" id="en-msj">' + e_(r.texto) + '</textarea>' }); }); return; } bajarB64(r); aviso('Documento descargado. Adjúntalo en tu correo: SIGSO no lo envía.'); } });
  }
  function bajarB64(r) { var bin = atob(r.contenido_base64), x = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) x[i] = bin.charCodeAt(i); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: r.mime })); a.download = r.nombre_archivo; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
  function vDudas() {
    var ds = p_.dudas, g = {}; ds.forEach(function (d) { (g[d.motivo] = g[d.motivo] || []).push(d); });
    return cab(ds.length ? pl(ds.length, 'duda abierta', 'dudas abiertas') : 'No hay dudas abiertas', ds.length ? 'Responde aquí y le llega a quien preguntó. Lo que no sepas, envíalo a Administración en un documento.' : '', paraEnviar().length ? b('Documento para Administración', 'doc', { variante: 'primario', icono: 'descargar' }) : '') +
      Object.keys(g).sort(function (x, y) { return g[y].length - g[x].length; }).map(function (k) { return '<section><h2 class="en-h2">' + e_(motivo(k)[1]) + ' <span class="en-t2">' + g[k].length + '</span></h2><div class="en-caja">' + g[k].map(function (d) {
        return '<div class="en-duda"><div class="en-sp"><div><b>' + e_(d.texto) + '</b><span class="en-t2">' + e_(corto(d.de)) + ' · ' + e_(d.encargo) + ' · ' + e_(d.nombre) + (d.rut ? ' · ' + e_(d.rut) : '') + '</span></div>' + (d.estado === 'CONSULTADA' ? mk('Consultada', 'du') : '') + '</div><div class="en-fx"><input class="sx2-input en-resp" id="en-r-' + d.duda_id + '" data-id="' + d.duda_id + '" maxlength="2000" placeholder="Escribe la respuesta" aria-label="Respuesta para ' + e_(d.nombre) + '">' + b('Responder', 'res', { datos: { id: d.duda_id } }) + b('Responder y usar siempre', 'res', { datos: { id: d.duda_id, v: '1' } }) + '</div></div>';
      }).join('') + '</div></section>'; }).join('') +
      (p_.reglas.length ? '<section><h2 class="en-h2">Respuestas que se usan siempre</h2><p class="en-t2">Las ve todo el equipo: no escribas nombres ni RUT.</p><div class="en-caja">' + p_.reglas.map(function (r) { return '<div class="en-duda en-sp"><div><b>' + e_(motivo(r.motivo)[1]) + '</b><span>' + e_(r.texto) + '</span></div>' + lk('Quitar', 'regla', { v: r.regla_id }) + '</div>'; }).join('') + '</div></section>' : '');
  }
  function responder(id, siempre) {
    var i = document.getElementById('en-r-' + id), t = i.value.trim(); if (!t) { i.focus(); return aviso('Escribe la respuesta primero.', 'error'); }
    var otras = {}; [].forEach.call(raiz_.querySelectorAll('.en-resp'), function (x) { if (x !== i && x.value) otras[x.id] = x.value; });
    return hacer('responderDudaEncargo', { duda_id: id, respuesta: t, siempre: siempre }, 'Respuesta enviada.').then(function (r) { if (r) return cargar().then(function () { Object.keys(otras).forEach(function (k) { var x = document.getElementById(k); if (x) x.value = otras[k]; }); }); });
  }

  // --- Reporte ------------------------------------------------------------------------------------------------------------------
  function cargarRep() { return hacer('getReporteEncargos', rango_).then(function (r) { if (r) { rep_ = r; if (v_ === 'rep') pintar(); } }); }
  function vReporte() {
    if (!rep_) return cab('Reporte') + U.esqueleto('tabla', 6);
    var R = rep_, P = R.personas, col = ['var(--sx-primario)', 'var(--sx-alerta)', 'var(--mod-proyectos)', 'var(--sx-ok)'], fr = function (t, f) { return '<tr><td>' + t + '</td>' + P.map(function (x) { return '<td>' + f(x) + '</td>'; }).join('') + '</tr>'; }, tab = function (c) { return '<div class="en-sc"><table class="en-dt"><thead><tr><th></th>' + P.map(function (x) { return '<th>' + e_(x.nombre.split(' ')[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' + c + '</tbody></table></div>'; };
    var h = cab('Reporte', 'Tiempo, aciertos y dudas de cada persona.', '<div class="en-fx en-fx--f">' + U.campo('Desde', '<input class="sx2-input" type="date" data-ec="desde" value="' + rango_.desde + '">') + U.campo('Hasta', '<input class="sx2-input" type="date" data-ec="hasta" value="' + rango_.hasta + '">') + (R.personas.some(function (x) { return x.filas; }) ? b('Descargar', 'bajarRep', { icono: 'descargar' }) : '') + '</div>');
    if (!P.some(function (x) { return x.filas; })) return h + nada('Todavía no hay nada que medir', 'El reporte se llena a medida que marcan sus filas.', 'grafico');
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
    U.formulario({ titulo: L ? 'Agregar un ítem' : 'Agregar a alguien que no está en el Excel', boton: 'Agregar', campos: U.campo(L ? 'Ítem' : 'Nombre completo', '<input class="sx2-input" name="nombre" maxlength="160">') + (L ? '' : U.campo('RUT', '<input class="sx2-input" name="rut" maxlength="14" placeholder="12.345.678-5">')),
      enviar: function (d) { d.encargo_id = id; return api('agregarFilaEncargo', d); }, listo: function (r) { h_ = r.data; aq_ = r.data.nueva; fl_ = 'pen'; modo_ = ''; pintar(); ver(); } });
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
    csv('Reporte de encargos ' + p_.hoy, l); aviso('Reporte descargado. Se abre con Excel.');
  }

  // --- Acciones -----------------------------------------------------------------------------------------------------------------------
  function copiar(t, msg) { var ok = function () { if (msg) aviso(msg); return true; }, no = function () { aviso('No se pudo copiar. Selecciónalo y usa Ctrl + C.', 'error'); return false; }; return navigator.clipboard ? navigator.clipboard.writeText(t).then(ok, no) : Promise.resolve(no()); }
  function nuevoEn() { var d = new Date(p_.hoy + 'T12:00:00Z'), n = 3; while (n) { d.setUTCDate(d.getUTCDate() + 1); if ([0, 6].indexOf(d.getUTCDay()) === -1) n -= 1; } return { tipo: 'T', items: [], previa: null, nombre: '', lista: '', para: '', plazo: d.toISOString().slice(0, 10) }; }
  var A = {
    v: function (d) { ir(d.v); }, abrir: function (d) { abrirEnc(d.id); }, fe: function (d) { fe_ = d.v; pintar(); }, fl: function (d) { fl_ = d.v; modo_ = ''; pintar(); }, fila: function (d) { if (d.id !== aq_) { aq_ = d.id; modo_ = ''; pintar(); } }, ir: function (d) { aq_ = d.id; modo_ = ''; fl_ = ''; bus_ = ''; pintar(); ver(); },
    copia: function (d) { copiar(d.v, 'Copiado.'); }, rut: function (d) { copiar(d.v, 'RUT copiado: pégalo en GDE.'); }, m: function (d) { pedir(d.v); }, mot: function (d) { mot_ = d.v; pintar('#en-tx'); }, modo: function (d) { modo_ = d.v; pintar('#en-tx'); },
    ob: function (d) { var o = document.getElementById('en-ob'); o.value = o.value.trim() && o.value.indexOf(d.v) === -1 ? o.value.trim() + '. ' + d.v : d.v; anotar(o.value); o.focus(); },
    duda: function () { var t = document.getElementById('en-tx'); if (!t.value.trim()) return t.focus(); marcar([aq_], 'D', { duda: { motivo: mot_ === 'GDE' ? 'OTRO' : mot_, texto: t.value.trim() } }); },
    sirve: function (d) { var r = p_.reglas.filter(function (x) { return x.regla_id === d.v; })[0], f = fila(aq_); f.obs = r.texto; modo_ = ''; anotar(r.texto); pintar(); aviso('Quedó en la observación. Ahora marca lo que hiciste.'); },
    fin: function () { var x = document.getElementById('en-ff').value, y = document.getElementById('en-fc').value; if (!x || !y) return aviso('Falta la fecha o la causal.', 'error'); marcar([aq_], 'F', { finiquito: { fecha: x, causal: y }, obs: 'Finiquito ' + f_(x) + ', causal ' + y }); },
    lote: function () { marcar(h_.filas.filter(function (f) { return !f.marca && f.gde && f.gde.basta; }).map(function (f) { return f.fila_id; }), 'R', { obs: 'Coincide con el listado de GDE' }); },
    obra: function (d) { hacer('mismaObraEncargo', { encargo_id: h_.encargo.encargo_id, excel: d.x, gde: d.y }).then(function (r) { if (r) { h_ = r; pintar(); } }); }, mas: fMas, guia: function () { U.drawer({ titulo: 'Qué hago si…', cuerpo: '<dl class="en-guia">' + GUIA.map(function (x) { return '<dt>' + e_(x[0]) + '</dt><dd>' + e_(x[1]) + '</dd>'; }).join('') + '</dl>' }); },
    sig: function () { cola_.then(function () { return cargar(); }).then(function () { var x = mios().filter(function (e) { return e.pendientes; })[0]; if (x) abrirEnc(x.encargo_id); else { aviso('No tienes más encargos por ahora.'); ir('ini'); } }); },
    entregar: function () { var e = h_.encargo; cola_.then(function () { return hacer('entregarEncargo', { encargo_id: e.encargo_id }, e.nombre + ' quedó entregada.'); }).then(function (r) { if (r) ir('ini'); }); },
    bien: function () { control({ bien: true }); }, error: function () { var t = document.getElementById('en-tx'); if (!t.value.trim()) return t.focus(); control({ bien: false, texto: t.value.trim() }); },
    dec: function (d) { var e = h_.encargo, go = function () { return hacer('decidirEncargo', { encargo_id: e.encargo_id, accion: d.v }, { DEVOLVER: 'Volvió a ' + corto(e.responsable_email) + '.', CERRAR: e.nombre + ' quedó cerrada.', REABRIR: 'Reabierta.' }[d.v]).then(function (r) { if (!r) return; if (d.v === 'DEVOLVER') ir('ini'); else { aq_ = null; fl_ = ''; cargar(); window.scrollTo(0, 0); } }); }; if (d.v !== 'REABRIR') return go(); U.confirmar({ titulo: '¿Reabrir ' + e.nombre + '?', texto: 'Vuelve a ' + corto(e.responsable_email) + ' y habrá que cerrarla de nuevo.', boton: 'Reabrir' }).then(function (si) { if (si) go(); }); },
    editar: fEditar, bajar: bajar, bajarRep: bajarRep, acceso: function (d) { fAcceso(d.v); }, meta: function () { U.formulario({ titulo: '¿Cuántas empresas son en total?', campos: U.campo('Total de empresas', '<input class="sx2-input" name="meta" inputmode="numeric" value="' + p_.meta + '">'), enviar: function (d) { return api('ajustarEncargos', d); }, listo: function () { cargar(); } }); }, traer: function () { hacer('traerAnteriorEncargos', {}, 'Listo: quedaron aquí con lo que ya se había revisado.').then(function (r) { if (r) cargar(); }); },
    nuevo: function () { nue_ = nuevoEn(); v_ = 'nue'; pintar(); window.scrollTo(0, 0); }, tipo: function (d) { nue_.tipo = d.v; pintar(); }, sacar: function (d) { nue_.items.splice(d.i, 1); previa(); }, acomodar: function (d) { nue_.items[d.i].acomodar = true; previa(); },
    parejo: function () { var c = {}, r = revisan(); nue_.items.forEach(function (x) { x.responsable_email = ''; }); r.forEach(function (x) { c[x.usuario_email] = carga(x.usuario_email); }); nue_.items.map(function (x, i) { return [x, nue_.previa[i].filas]; }).sort(function (x, y) { return y[1] - x[1]; }).forEach(function (x) { var q = Object.keys(c).sort(function (m, n) { return c[m] - c[n]; })[0]; x[0].responsable_email = q; c[q] += x[1]; }); pintar(); },
    crear: function () { var N = nue_; if (N.ocupado) return; N.ocupado = true; pintar(); hacer('crearEncargos', { tipo: N.tipo, plazo: N.plazo, confirmar: true, items: N.tipo === 'L' ? [{ nombre: N.nombre, texto: N.lista, responsable_email: N.para }] : N.items }).then(function (r) { N.ocupado = false; if (!r) return pintar(); aviso(r.creados === 1 ? 'Encargo entregado.' : r.creados + ' encargos entregados.'); nue_ = null; ir('ini'); }); },
    doc: function (d) { fDocumento(d.id); }, res: function (d) { responder(d.id, d.v === '1'); }, regla: function (d) { hacer('quitarReglaEncargo', { regla_id: d.v }, 'Ya no se sugiere.').then(function (r) { if (r) cargar(); }); }
  };
  function anotar(t) { var id = h_.encargo.encargo_id, fi = aq_; fila(fi).obs = t; clearTimeout(tn_); tn_ = setTimeout(function () { encolar(function () { return api('anotarEncargo', { encargo_id: id, fila_id: fi, obs: t }).then(function (r) { if (!r || !r.ok) mal(r); }); }); }, 500); }
  function escuchar(el) {
    if (el.getAttribute('data-en-ok')) return; el.setAttribute('data-en-ok', '1');
    el.addEventListener('click', function (ev) { var x = ev.target.closest('.js-en-nav'); if (x) return ir(x.getAttribute('data-id')); x = ev.target.closest('[data-en]'); if (x && !x.disabled) A[x.getAttribute('data-en')](Object.assign({}, x.dataset)); });
    el.addEventListener('input', function (ev) { var i = ev.target, k = i.getAttribute('data-ei'); if (k === 'bus') { bus_ = i.value; pintar('.en-bus'); } else if (k === 'ob') anotar(i.value); else if (k) { nue_[k] = i.value; var z = el.querySelector('[data-en=crear]'); z.disabled = !(nue_.nombre.trim() && nue_.lista.trim() && nue_.para); } });
    el.addEventListener('change', function (ev) {
      var i = ev.target, k = i.getAttribute('data-ec'), n = Number(i.getAttribute('data-i')); if (!k) return;
      if (k === 'fp') { fp_ = i.value; pintar(); } else if (k === 'plazo') nue_.plazo = i.value; else if (k === 'para') { nue_.para = i.value; pintar('[data-ec=para]'); } else if (k === 'resp') { nue_.items[n].responsable_email = i.value; pintar('[data-ec=resp][data-i="' + n + '"]'); } else if (k === 'nom') { nue_.items[n].nombre = i.value.trim(); previa(); } else if (k === 'arch') sumar(i.files); else if (k === 'desde' || k === 'hasta') { rango_[k] = i.value; cargarRep(); }
      else if (k === 'gde' && i.files[0]) leerHojas(i.files[0]).then(function (t) { return cola_.then(function () { return hacer('compararEncargo', { encargo_id: h_.encargo.encargo_id, texto: t.length ? t[0].texto : '' }); }); }, function (er) { aviso(er.message, 'error'); }).then(function (r) { if (!r) { i.value = ''; return; } h_ = r; aq_ = primera(); var s = r.resumen; aviso(s.coinciden + ' de ' + s.filas + ' coinciden con GDE.' + (s.nuevos ? ' ' + (s.nuevos === 1 ? 'Se agregó 1 persona que no está' : 'Se agregaron ' + s.nuevos + ' personas que no están') + ' en el Excel.' : '')); pintar(); });
    });
    ['dragover', 'drop'].forEach(function (t) { el.addEventListener(t, function (ev) { if (v_ !== 'nue' || !nue_ || nue_.tipo !== 'T' || !ev.dataTransfer || [].indexOf.call(ev.dataTransfer.types || [], 'Files') === -1) return; ev.preventDefault(); if (t === 'drop') sumar(ev.dataTransfer.files); }); });
    el.addEventListener('keydown', function (ev) { var i = ev.target; if (ev.key === 'Enter' && !ev.shiftKey) { if (i.id === 'en-tx') { ev.preventDefault(); return modo_ === 'MAL' ? A.error() : A.duda(); } if (i.classList.contains('en-resp')) { ev.preventDefault(); return responder(i.getAttribute('data-id')); } } });
  }
  document.addEventListener('keydown', function (ev) {
    if (v_ !== 'hoja' || !h_ || !raiz_ || !raiz_.offsetParent || document.querySelector('.sx2-drawer, .sx2-dialogo') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape' && modo_) { modo_ = ''; return pintar(); }
    if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) || !(mia() || enControl())) return;
    var m = marcas(h_.encargo.tipo)[Number(ev.key) - 1];
    if (m && mia() && aq_ && !ev.repeat) { ev.preventDefault(); pedir(m[0]); } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); var l = visibles(), i = l.map(function (f) { return f.fila_id; }).indexOf(aq_) + (ev.key === 'ArrowDown' ? 1 : -1); if (l[i]) { aq_ = l[i].fila_id; modo_ = ''; pintar(); ver(); } }
  });

  function abrir() {
    var c = document.getElementById('modulo-control_trabajadores'); if (!c) return;
    if (!c.querySelector('.en')) c.innerHTML = '<div class="sx2 dp"><div class="sx2-pagina"><div class="en"></div></div></div>';
    montar(c.querySelector('.en'), { entra: true });
  }
  function refrescar() { if (raiz_ && p_ && ctx_.entra && !enCola_ && !modo_ && v_ !== 'nue' && !document.querySelector('.sx2-drawer, .sx2-dialogo') && !escribiendo() && ![].some.call(raiz_.querySelectorAll('.en-resp'), function (x) { return x.value; })) cargar(); }
  window.SigsoEncargos = { montar: montar, abrir: abrir, refrescar: refrescar };
})();
