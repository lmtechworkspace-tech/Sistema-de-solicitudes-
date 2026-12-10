/**
 * finanzas-hoja-tabla.js — La planilla del banco de Finanzas, pieza «tabla»: la hoja como planilla: celdas, edición con teclado, guardado en orden, autocompletar, meses y pegar.
 *
 * H13 (09-12-2026): la planilla era un solo archivo de 2.269 líneas; se separó en 5 piezas que se cargan
 * en orden (base → vista → tabla → reportes → v4). Comparten un espacio común, H: lo que una pieza usa de
 * otra se escribe H.nombre, y cada pieza publica al final lo suyo que usan las demás. Lo que cambia mientras
 * se usa (la pantalla abierta, el catálogo, lo que se rescata, la cola de guardado y los menús) vive solo en H.
 */
(function () {
  'use strict';

  var H = window.SigsoFinanzasHojaPiezas || (window.SigsoFinanzasHojaPiezas = {});
  var U = UIv2;

  // ---- «?» de las columnas ------------------------------------------------------------------
  H.popA_ = null;
  function cerrarAyudaCol() { if (H.popA_) { if (H.popA_.el.parentNode) H.popA_.el.parentNode.removeChild(H.popA_.el); H.popA_.btn.setAttribute('aria-expanded', 'false'); H.popA_ = null; } }
  function abrirAyudaCol(btn) {
    var mismo = H.popA_ && H.popA_.btn === btn; cerrarAyudaCol(); if (mismo) return;
    var a = H.AYUDA_COL[btn.dataset.col]; if (!a) return;
    var el = document.createElement('div'); el.className = 'fin5-pop-ayuda'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', a.t);
    el.innerHTML = '<b class="fin5-pop-ayuda__t">' + H.txt(a.t) + '</b><p>' + H.txt(a.que) + '</p><ul>' + a.como.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
    document.body.appendChild(el);
    var r = btn.getBoundingClientRect();
    el.style.top = Math.min(r.bottom + 8, window.innerHeight - el.offsetHeight - 8) + 'px';
    el.style.left = Math.max(8, Math.min(r.left - 20, window.innerWidth - el.offsetWidth - 8)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    H.popA_ = { el: el, btn: btn };
  }
  // Plan sugerido para un gasto sin plan: el de la última vez con ese nombre o el que se reconoce en el texto.
  function sugerirPlan(f) {
    if (!f || f.plan || !(f.monto < 0) || !/^ABONO/.test(f.obs || '')) return '';
    var m = ((H.est_.datos && H.est_.datos.listas.memoria) || {})[H.norm(f.nombre).replace(/\s+/g, ' ').trim()];
    if (m && m.plan_gasto) return m.plan_gasto;
    var t = H.norm((f.nombre || '') + ' ' + (f.glosa || ''));
    for (var i = 0; i < H.CLAVES_PLAN.length; i++) if (H.CLAVES_PLAN[i][0].test(t)) return H.CLAVES_PLAN[i][1];
    return '';
  }
  // Después de poner un plan: las otras filas sin plan que se parecen (mismo detalle del banco y día, o mismo nombre).
  function ofrecerParecidas(f, plan) {
    var sim = H.est_.datos.filas.filter(function (g) {
      return g !== f && !g.plan && g.monto < 0 && /^ABONO/.test(g.obs || '') && !g.temp &&
        ((g.glosa && H.norm(g.glosa) === H.norm(f.glosa) && g.fecha === f.fecha) || (f.nombre && H.norm(g.nombre) === H.norm(f.nombre)));
    });
    H.est_.oferta = sim.length ? { plan: plan, ids: sim.map(function (g) { return g.id; }), hasta: Date.now() + 30000 } : null;
    ayuda();
  }
  // Acepta sugerencias con respaldo del banco: el servidor anota cada fila y recuerda por quién pagó cada RUT.
  function aceptarDoc(ids) {
    if (!ids.length || !H.editable()) return;
    encolar(function () {
      return H.x_.api('finanzasAceptarSugerenciasDoc', { ids: ids, cuenta_ref: H.est_.cuenta, periodo: H.est_.periodo }).then(function (r) {
        if (!r || !r.ok) { H.error(r, 'No se pudo anotar.'); return; }
        H.est_.guardados = H.est_.guardados.concat(ids);
        mensaje(r.data.anotadas + ' fila(s) anotada(s) con lo sugerido' + (r.data.errores.length ? ' · ' + r.data.errores.length + ' no se pudieron' : ''));
      });
    });
  }
  // Pone de una vez los N° de factura sugeridos con certeza alta (mismo cliente y mismo monto). Las de solo monto, una a una.
  function ponerFacturasSugeridas() {
    var filas = H.est_.datos.filas.filter(function (f) { return f.sug_fact && !f.fact && f.sug_fact.certeza === 'alta'; });
    if (!filas.length) return;
    U.confirmar({ titulo: '¿Poner ' + filas.length + ' N° de factura?', texto: filas.slice(0, 8).map(function (f) { return H.corta(f.fecha) + ' ' + (f.nombre || '') + ' → ' + f.sug_fact.fact; }).join('; ') + (filas.length > 8 ? '; …' : '') + '.', boton: 'Ponerlos' }).then(function (si) {
      if (!si) return;
      filas.forEach(function (f) {
        var n = f.sug_fact.fact; f.fact = n;
        encolar(function () {
          return H.x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: { fact: n } }).then(function (r) {
            if (!r || !r.ok) { f.fact = ''; H.error(r, 'No se pudo guardar.'); return; }
            if (r.data && r.data.version !== undefined) f.version = r.data.version;
            H.est_.guardados.push(f.id);
          });
        });
      });
      repintarHoja(); mensaje(filas.length + ' factura(s) quedaron pagadas');
    });
  }
  function aplicarOferta() {
    var o = H.est_.oferta; if (!o) return;
    var filas = H.est_.datos.filas.filter(function (g) { return o.ids.indexOf(g.id) !== -1 && !g.plan; });
    H.est_.oferta = null;
    U.confirmar({ titulo: '¿Poner «' + o.plan + '» en ' + filas.length + ' fila(s) más?', texto: filas.slice(0, 8).map(function (g) { return H.corta(g.fecha) + ' · ' + (g.nombre || 'sin nombre') + ' · ' + H.plata(g.monto); }).join('; ') + (filas.length > 8 ? '; …' : '') + '.', boton: 'Poner el plan' }).then(function (si) {
      if (!si) { ayuda(); return; }
      filas.forEach(function (g) {
        g.plan = o.plan;
        encolar(function () {
          return H.x_.api('finanzasHojaGuardar', { id: g.id, expected_version: g.version, campos: { plan: o.plan } }).then(function (r) {
            if (!r || !r.ok) { g.plan = ''; H.error(r, 'No se pudo guardar.'); return; }
            if (r.data && r.data.version !== undefined) g.version = r.data.version;
            H.est_.guardados.push(g.id);
          });
        });
      });
      repintarHoja(); mensaje('Plan «' + o.plan + '» puesto en ' + filas.length + ' fila(s)');
    });
  }
  // ---- Cuenta de paso: el BCI recibe todo, paga lo de los clientes y traspasa los honorarios; debe quedar en $0 ----
  function pasoHtml(d) {
    var c = d.cuenta_paso;
    if (!c) return '<div class="fin5-paso-env">' + (H.puede('CONFIGURAR') && H.editable() ? '<p class="fin5-nota fin5-paso-ofrecer">' + U.ico('info', 13) + ' ¿Esta cuenta solo recibe y reparte (pagos de clientes y traspaso de honorarios)? <button type="button" class="sx2-enlace js-f5-paso-config">Marcarla como cuenta de paso</button></p>' : '') + '</div>';
    var ok = c.en_cero, partes = [
      ['Honorarios por traspasar', c.por_traspasar, 'acento'], ['Dinero de clientes por pagar', c.clientes, 'violeta'], ['Préstamos', c.prestamos, 'neutro'], ['Sin anotar o completar', c.sin_completar, 'alerta'], ['Saldo con que empezó el control', c.saldo_inicial || 0, 'neutro']
    ].filter(function (x) { return Math.abs(x[1]) > 0; });
    var base = partes.reduce(function (a, x) { return a + Math.abs(x[1]); }, 0) || 1;
    return '<div class="fin5-paso-env"><section class="fin5-card fin5-cpaso fin5-cpaso--' + (ok ? 'ok' : 'alerta') + ' fin5-entra" style="--i:3" aria-label="Cuenta de paso">' +
      '<header class="fin5-card__cab"><h2>Cuenta de paso <button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="paso" aria-label="¿Qué es la cuenta de paso?">?</button></h2><span class="fin5-pildora fin5-pildora--' + (ok ? 'ok">' + U.ico('check', 13) + 'En $0' : 'alerta">Debe quedar en $0') + '</span></header>' +
      '<div class="fin5-cpaso__saldo"><small>Saldo al cierre de ' + H.txt(H.mesLargo(d.periodo)) + '</small><b class="' + (ok ? 'fin2-pos' : '') + '">' + (c.saldo_final === null ? '—' : H.plata(c.saldo_final)) + '</b>' + (c.destino ? '<span>Honorarios → ' + H.txt(c.destino.nombre) + '</span>' : '') + '</div>' +
      semanasHtml(c) +
      (partes.length && !ok ? '<div class="fin5-pila" role="img" aria-label="De qué se compone el saldo">' + partes.map(function (x) { return '<span class="fin5-cpaso__seg fin5-cpaso__seg--' + x[2] + '" style="width:' + (Math.abs(x[1]) / base * 100).toFixed(1) + '%" title="' + H.txt(x[0]) + ': ' + H.plata(x[1]) + '"></span>'; }).join('') + '</div>' : '') +
      (ok ? '<p class="fin5-cpaso__ok">' + U.ico('check', 14) + 'Todo lo que entró ya se pagó por los clientes o se traspasó a la cuenta de la empresa.</p>'
        : '<ul class="fin5-cpaso__lista">' + c.pendientes.map(function (x) { return '<li><div><b>' + H.txt(x.titulo) + '</b><small>' + H.txt(x.como) + '</small></div><span class="' + (x.monto < 0 ? 'fin2-neg' : '') + '">' + H.plata(x.monto) + '</span></li>'; }).join('') + '</ul>') +
      (c.diferencia ? '<p class="fin5-nota">' + U.ico('alerta', 13) + ' ' + H.plata(c.diferencia) + ' que no se explican con la planilla: revisa la cartola.</p>' : '') +
      '<p class="fin5-nota">Control desde ' + H.txt(H.mesLargo(c.desde)) + '. ' + (H.puede('CONFIGURAR') ? '<button type="button" class="sx2-enlace js-f5-paso-config">Cambiar</button>' : '') + '</p></section></div>';
  }
  // Monto corto para espacios chicos: $12,5 M · $865 mil · $4.200.
  function compacto(v) { var a = Math.abs(v), s = v < 0 ? '−$' : '$'; return a >= 1e6 ? s + (a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' M' : a >= 1e4 ? s + Math.round(a / 1e3) + ' mil' : H.plata(v); }
  // Corte semanal: «cada semana debe estar en cero». Una ficha por semana con el saldo de ese día.
  function semanasHtml(c) {
    if (!c.semanas || !c.semanas.length) return '';
    return '<div class="fin5-sem"><small class="fin5-sem__t">Cada semana</small><ol>' + c.semanas.map(function (w) {
      var sin = w.saldo === null, tono = sin ? 'neutro' : w.en_cero ? 'ok' : 'alerta';
      var tip = H.corta(w.desde) + ' al ' + H.corta(w.hasta) + ': saldo ' + (sin ? 'sin cartola' : H.plata(w.saldo)) + (sin || w.en_cero ? '' : ' · honorarios por traspasar ' + H.plata(w.por_traspasar) + ' · de clientes ' + H.plata(w.clientes || 0));
      return '<li class="fin5-sem__d fin5-sem__d--' + tono + '" title="' + H.txt(tip) + '"><button type="button" class="fin5-sem__b js-f5-sem" data-i="' + c.semanas.indexOf(w) + '" aria-pressed="' + (c.semanas.indexOf(w) === semanaElegida(c)) + '" aria-label="' + H.txt('Semana del ' + H.corta(w.desde) + ' al ' + H.corta(w.hasta) + ': ¿de qué es el saldo?') + '"><span>' + H.txt(Number(w.desde.slice(8)) + '–' + Number(w.hasta.slice(8))) + '</span><b>' + (sin ? '—' : w.en_cero ? U.ico('check', 12) + '$0' : H.txt(compacto(w.saldo))) + '</b></button></li>';
    }).join('') + '</ol><div class="fin5-sem__det js-f5-sem-det" aria-live="polite">' + semanaDetalleHtml(c) + '</div></div>';
  }
  // La semana que se explica: la elegida, o la última que no quedó en $0.
  function semanaElegida(c) {
    if (H.est_.semSel != null && c.semanas[H.est_.semSel]) return H.est_.semSel;
    for (var i = c.semanas.length - 1; i >= 0; i--) if (c.semanas[i].saldo !== null && !c.semanas[i].en_cero) return i;
    return c.semanas.length - 1;
  }
  // v5.9 · «Me sobraron 200 mil, ¿de qué son?»: el saldo de esa semana, parte por parte.
  function semanaDetalleHtml(c) {
    var w = c.semanas[semanaElegida(c)]; if (!w) return '';
    var cab = '<b>Semana del ' + H.txt(H.corta(w.desde) + ' al ' + H.corta(w.hasta)) + '</b> · saldo ' + (w.saldo === null ? 'sin cartola' : H.plata(w.saldo));
    if (w.saldo === null) return '<p class="fin5-nota">' + cab + '. Falta cargar la cartola de esos días.</p>';
    if (w.en_cero) return '<p class="fin5-nota">' + U.ico('check', 13) + ' ' + cab + ': en $0.</p>';
    var l = [];
    if (w.por_traspasar) l.push(['Honorarios por traspasar a la cuenta de la empresa', w.por_traspasar, '']);
    (w.detalle || []).forEach(function (x) { l.push([x.cliente + (x.monto > 0 ? ' · dinero del cliente por pagar o a su favor' : ' · se pagó más de lo que mandó'), x.monto, '']); });
    if (w.prestamos) l.push(['Préstamos y aportes', w.prestamos, '']);
    if (w.sin_completar) l.push(['Movimientos sin anotar o completar', w.sin_completar, 'alerta']);
    if (w.sin_identificar) l.push(['Sin identificar: no calza con ningún cliente', w.sin_identificar, 'alerta']);
    return '<p class="fin5-nota">' + cab + ' = </p><ul class="fin5-cpaso__lista">' + l.map(function (x) { return '<li' + (x[2] ? ' class="fin5-sem__alerta"' : '') + '><div><b>' + H.txt(x[0]) + '</b></div><span class="' + (x[1] < 0 ? 'fin2-neg' : '') + '">' + H.plata(x[1]) + '</span></li>'; }).join('') + '</ul>';
  }
  function configurarPaso() {
    var d = H.est_.datos, c = d.cuenta_paso, otras = d.cuentas.filter(function (x) { return x.id !== d.cuenta_ref; });
    var meses = H.ultimosMeses(18);
    U.formulario({ titulo: 'Cuenta de paso', subtitulo: '<span class="fin2-ayuda">' + H.txt((d.cuentas.filter(function (x) { return x.id === d.cuenta_ref; })[0] || {}).nombre || '') + '</span>', boton: 'Guardar',
      campos: '<p class="fin2-ayuda">Una cuenta de paso recibe el dinero de los clientes, paga sus IVA e imposiciones y traspasa los honorarios a la cuenta de la empresa. Al cierre debe quedar en $0: SIGSO muestra qué falta para llegar a cero.</p>' +
        U.campo('¿Es cuenta de paso?', '<select name="activa" class="sx2-input"><option value="si"' + (c || !d.cuenta_paso ? ' selected' : '') + '>Sí</option><option value="no">No (quitar el control)</option></select>') +
        U.campo('Desde qué mes', '<select name="desde" class="sx2-input">' + meses.map(function (m) { return '<option value="' + m + '"' + ((c ? c.desde : d.periodo) === m ? ' selected' : '') + '>' + H.txt(H.mesLargo(m)) + '</option>'; }).join('') + '</select>', 'Desde ese mes se suma lo que entra, se paga y se traspasa.') +
        U.campo('Cuenta de la empresa (adonde van los honorarios)', '<select name="destino_ref" class="sx2-input"><option value="">Todavía no existe o no está en SIGSO</option>' + otras.map(function (x) { return '<option value="' + H.txt(x.id) + '"' + (c && c.destino && c.destino.id === x.id ? ' selected' : '') + '>' + H.txt(x.nombre) + '</option>'; }).join('') + '</select>', 'Al traspasar, anota el movimiento con el plan «Traspaso a cuenta empresa».'),
      enviar: function (v) { return H.x_.api('finanzasGuardarCuentaPaso', { cuenta_ref: d.cuenta_ref, activa: v.activa !== 'no', desde: v.desde, destino_ref: v.destino_ref }); },
      aviso: 'Listo.', listo: function () { H.recargar(null); } });
  }
  function mesVecino(p, n) { var a = String(p).split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function filtrosHtml(d) {
    var pref = function (k, t, ico, tit) { return '<button type="button" class="fin5-vista__b js-f5-pref" data-p="' + k + '" aria-pressed="' + !!H.PREF_[k] + '" title="' + tit + '" aria-label="' + t + '">' + ico + '</button>'; };
    return '<div class="fin5-filtros">' + chipsHtml(d) +
      '<div class="fin5-vista" role="group" aria-label="Cómo se ve la planilla">' + pref('foco', 'Solo lo pendiente', U.ico('diana', 14), 'Atenúa lo que está bien y deja a la vista lo que hay que tocar') +
        pref('grande', 'Letra grande', '<b class="fin5-vista__aa">Aa</b>', 'Letra y filas más grandes') + '</div>' +
      '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar" placeholder="Buscar nombre, monto, plan o factura…" value="' + H.txt(H.est_.busca) + '" aria-label="Buscar en la planilla"></label></div>';
  }
  function chipsHtml(d) {
    return '<div class="fin5-chips" role="group" aria-label="Filtrar filas">' +
      H.FILTROS.map(function (o) {
        var n = d.filas.filter(function (f) { return H.pasaFiltro(f, o[0]); }).length;
        if (o[0] !== 'todas' && !n) return '';
        return '<button type="button" class="fin5-chip js-f5-filtro' + (o[0] === 'falta' || o[0] === 'completar' ? ' fin5-chip--alerta' : '') + '" data-f="' + o[0] + '" aria-pressed="' + (H.est_.filtro === o[0]) + '">' + H.txt(o[1]) + '<span>' + n + '</span></button>';
      }).join('') + '</div>';
  }
  function hojaHtml(d, animar) {
    var ed = H.editable();
    return '<section class="fin5-card fin5-tabla fin5-entra" style="--i:3"><div class="fin4-hoja-env" tabindex="-1"><table class="fin4-hoja' + (animar && !H.reducido() ? ' fin5-hoja--entra' : '') + '" aria-label="Planilla de ' + H.txt(H.mesLargo(d.periodo)) + '"><thead><tr><th class="fin4-idx">#</th>' +
      H.COLS.concat([['saldo', 'Saldo'], ['que', 'Estado']]).map(function (k) { return '<th class="' + (k[0] === 'monto' || k[0] === 'saldo' ? 'fin4-n' : '') + '"><span class="fin5-th">' + k[1] + '<button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="' + k[0] + '" aria-label="¿Qué va en ' + H.txt(k[1]) + '?" aria-haspopup="dialog">?</button></span></th>'; }).join('') + '</tr></thead><tbody>' +
      cuerpoHoja(ed) + '</tbody></table></div>' +
      '<footer class="fin5-tabla__pie"><span class="fin5-tabla__ico">' + U.ico(ed ? 'editar' : 'ojo', 14) + '</span><p class="fin4-ayuda js-f4-ayuda" aria-live="polite"></p>' +
      '<span class="fin5-acc-fila js-f5-acc-fila"></span><span class="fin5-guardado js-f5-guardado" aria-live="polite"></span>' +
      (ed ? '' : '<p class="fin5-nota">' + (d.cerrado ? 'El mes está cerrado: la planilla se ve, pero no se edita.' : 'Tu acceso es de lectura.') + '</p>') + '</footer></section>';
  }
  function cuerpoHoja(ed) {
    var l = H.lineas();
    var vacia = (H.est_.datos.filas || []).length && !l.some(function (z) { return z.f; });
    return (vacia ? '<tr class="fin5-sin"><td colspan="' + (H.COLS.length + 3) + '">' + U.ico('lupa', 16) + ' Ninguna fila coincide con el filtro. <button type="button" class="sx2-enlace js-f5-limpiar">Ver todas</button></td></tr>' : '') +
      l.map(function (z, i) { return separadorDia(l, i) + filaHtml(z, i, ed); }).join('');
  }

  // Separador entre días: «lunes 21 de septiembre · 5 movimientos · neto +$…» (los totales del día completo).
  function separadorDia(l, i) {
    var z = l[i]; if (!z.f || z.f.temp || !z.f.fecha) return '';
    var ant = i > 0 && l[i - 1].f ? l[i - 1].f.fecha : '';
    if (ant === z.f.fecha) return '';
    var f = z.f.fecha, del = H.est_.datos.filas.filter(function (x) { return x.fecha === f; }), neto = del.reduce(function (a, x) { return a + (x.monto || 0); }, 0);
    if (del.length < 2) return '';
    var dia = H.DIAS_[new Date(f + 'T12:00:00Z').getUTCDay()];
    return '<tr class="fin5-dia" aria-hidden="true"><td colspan="' + (H.COLS.length + 3) + '"><span><b>' + H.txt(dia.charAt(0).toUpperCase() + dia.slice(1) + ' ' + Number(f.slice(8)) + ' de ' + H.MESES_[Number(f.slice(5, 7)) - 1]) + '</b>' +
      '<small>' + del.length + ' movimiento' + (del.length === 1 ? '' : 's') + ' · neto <i class="' + (neto < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + (neto < 0 ? '−' : '+') + H.txt(H.plata(Math.abs(neto))) + '</i></small></span></td></tr>';
  }
  function atajosHtml() {
    if (!H.editable()) return '';
    return '<section class="fin5-card fin5-atajos fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Atajos</h2></header>' +
      '<div class="fin5-atajos__obs">' + Object.keys(H.ATAJO_OBS).map(function (k) { return '<span title="' + H.txt(H.AYUDA_OBS[H.ATAJO_OBS[k]]) + '"><kbd>' + k + '</kbd>' + H.txt(H.ATAJO_OBS[k]) + '</span>'; }).join('') + '</div>' +
      '<ul class="fin5-atajos__teclas"><li><kbd>Enter</kbd> escribe · guarda y baja</li><li><kbd>Tab</kbd> siguiente celda</li><li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> moverse</li><li><kbd>Supr</kbd> borra la celda</li><li><kbd>Ctrl</kbd>+<kbd>V</kbd> pega filas del Excel</li></ul></section>';
  }
  function valores(z) {
    if (z.nueva) { var b = H.est_.borrador; return { fecha: b.fecha ? H.corta(b.fecha) : '', nombre: b.nombre || '', obs: b.obs || '', plan: b.plan || '', monto: b.monto ? H.plata(b.monto) : '', grupo: b.grupo || '', fact: b.fact || '', glosa: b.glosa || '' }; }
    var f = z.f;
    return { fecha: H.corta(f.fecha), nombre: f.nombre, obs: f.obs, plan: f.plan, monto: H.plata(f.monto), grupo: f.grupo, fact: f.fact, glosa: f.glosa };
  }
  function bloqueada(z, campo) {
    if (z.nueva) return false;
    if (z.f.temp) return true;
    if (z.f.partes > 1 && campo === 'monto') return true;
    if (z.f.banco !== 'esperando' && (campo === 'fecha' || campo === 'monto' || campo === 'glosa')) return true;
    return false;
  }
  var OBS_TONO = { ABONO: 'ok', 'ABONO RENTA': 'info', IVA: 'violeta', IMPOSICIONES: 'violeta', SALDO: 'info', PENDIENTE: 'alerta' };
  function filaHtml(z, i, ed) {
    var f = z.f || {}, v = valores(z);
    var clase = z.nueva ? 'fin4-fila--nueva' : f.temp ? 'fin5-pendiente' : f.banco === 'falta' ? 'fin4-fila--falta' : (f.que && f.que.k === 'rev') ? 'fin4-fila--rev' : '';
    var sug = !z.nueva && f.banco === 'falta' && !f.nombre ? sugerirNombre(f) : '';
    var ph = z.nueva ? { fecha: H.corta(fechaDefecto()), nombre: 'escribe aquí para anotar', obs: 'OBS', monto: '+ entra / − sale' } : f.banco === 'falta' ? { nombre: sug ? '¿' + sug + '? ↵' : '¿quién es?', obs: 'OBS' } : {};
    var falta = z.nueva ? null : H.faltaDe(f), sugPlan = falta && falta.tipo === 'plan' ? sugerirPlan(f) : '';
    if (falta && falta.tipo === 'plan') ph.plan = sugPlan ? '¿' + sugPlan + '? ↵' : 'falta: ¿en qué se gastó?';
    if (!z.nueva && f.sug_fact && !f.fact) ph.fact = '¿' + f.sug_fact.fact + '? ↵';
    if (falta && falta.tipo === 'obs') ph.obs = 'falta la OBS';
    if (falta && falta.tipo === 'nombre') ph.nombre = 'falta el nombre';
    var grupo = !z.nueva && f.grupo ? (H.est_.datos.grupos || []).filter(function (g) { return g.letra === f.grupo; })[0] : null;
    var banco = z.nueva ? (listo() ? '<span class="fin4-chip fin4-chip--borr">Enter guarda</span>' : H.est_.borrador.fecha || H.est_.borrador.monto || H.est_.borrador.nombre ? '<span class="fin4-chip fin4-chip--borr">sin guardar</span>' : '')
      : f.temp ? '<span class="fin4-chip fin4-chip--esp"><i></i>guardando…</span>'
        : (f.banco === 'ok' ? '<span class="fin4-chip fin4-chip--ok" title="Está en la cartola del banco"><i></i>en banco</span>' : f.banco === 'esperando' ? '<span class="fin4-chip fin4-chip--esp" title="Anotada; el banco todavía no la trae"><i></i>esperando</span>' : '<span class="fin4-chip fin4-chip--falta" title="Está en el banco y falta anotarla"><i></i>falta anotar</span>') +
          (f.fecha_banco ? '<small class="fin5-fbanco" title="El banco lo contabilizó el ' + H.txt(f.fecha_banco.split('-').reverse().join('-')) + '">banco ' + H.txt(H.corta(f.fecha_banco)) + '</small>' : '') +
          (f.movida ? '<small class="fin5-fbanco fin5-fbanco--movida" title="Pasada a este mes a mano">movida</small>' : '');
    var doc = !z.nueva && !f.temp && f.sug_doc && f.sug_doc.nombre && (f.banco === 'falta' || !f.nombre) ? f.sug_doc : null;
    var que = z.nueva || f.temp ? '' : doc && ed ? '<button type="button" class="fin5-doc-btn fin5-doc-btn--' + doc.certeza + ' js-f5-doc-ok" data-id="' + H.txt(f.id) + '" title="' + H.txt(doc.fuente + ': ' + doc.motivo) + '">' + U.ico('check', 12) + H.txt(doc.nombre + (doc.obs ? ' · ' + doc.obs : '')) + '</button><small class="fin4-que-cli">' + H.txt(doc.certeza === 'alta' ? 'según ' + doc.fuente.toLowerCase() : 'por confirmar') + '</small>' : (falta && ed ? '<button type="button" class="fin5-que-btn js-f5-completar" data-i="' + i + '" data-col="' + falta.col + '" title="Completar ahora">' + U.ico('editar', 12) + H.txt(falta.t) + '</button>'
      : '<span class="fin4-que fin4-que--' + (falta ? 'alerta' : H.QUE_TONO[f.que.k] || 'neutro') + '">' + H.txt(falta ? falta.t : f.que.t) + '</span>') + (f.cliente && f.cliente !== f.nombre ? '<small class="fin4-que-cli">' + H.txt(f.cliente) + '</small>' : '');
    var obs = z.nueva ? H.est_.borrador.obs : f.obs;
    var firma = z.nueva ? JSON.stringify(H.est_.borrador) + listo() : [f.version, f.saldo, f.banco, f.que && f.que.t, f.cliente, f.fecha, f.fecha_banco, f.movida, v.nombre, v.obs, v.plan, v.monto, v.grupo, v.fact, v.glosa, sug, sugPlan, grupo && grupo.cliente, f.sug_fact && f.sug_fact.fact, f.sug_doc && f.sug_doc.nombre].join('|');
    return '<tr class="fin4-fila ' + clase + '" data-i="' + i + '"' + (f.id ? ' data-id="' + H.txt(f.id) + '"' : '') + (f.grupo ? ' data-grupo="' + H.txt(f.grupo) + '"' : '') + (z.nueva || f.temp ? '' : ' data-k="' + (falta ? 'pend' : f.que.k) + '"' + (falta || f.banco === 'esperando' ? ' data-pend="1"' : '')) + ' data-firma="' + H.txt(firma) + '" style="--i:' + Math.min(i, 24) + '"><td class="fin4-idx">' + (z.nueva ? '+' : f.temp ? '…' : f._n) + '</td>' +
      H.COLS.map(function (k, j) {
        var b = bloqueada(z, k[0]);
        var num = k[0] === 'monto';
        var tono = num && !z.nueva ? (f.monto < 0 ? ' fin2-neg' : ' fin2-pos') : num && H.est_.borrador.monto ? (H.est_.borrador.monto < 0 ? ' fin2-neg' : ' fin2-pos') : '';
        var extra = k[0] === 'obs' && obs ? ' fin5-obs fin5-obs--' + (OBS_TONO[obs] || 'neutro') : '';
        var m = num ? (z.nueva ? H.est_.borrador.monto : f.monto) : 0;
        // El monto se ve como en un estado de cuenta: verde con + si entró, rojo con − si salió.
        var contenido = num && m ? '<span class="fin5-mt fin5-mt--' + (m < 0 ? 'sale' : 'entra') + '" title="' + (m < 0 ? 'Salió de la cuenta' : 'Entró a la cuenta') + '"><i aria-hidden="true">' + (m < 0 ? '−' : '+') + '</i>' + H.txt(H.plata(Math.abs(m))) + '</span>'
          : k[0] === 'grupo' && v.grupo ? '<span class="fin5-gr" style="--gh:' + H.tonoGrupo(v.grupo) + '" title="Grupo ' + H.txt(v.grupo) + (grupo ? ' · ' + H.txt(grupo.cliente || 'sin nombre') + ' · ' + grupo.filas + ' fila(s) · sobra ' + H.txt(H.plata(grupo.suma)) : '') + '">' + H.txt(v.grupo) + '</span>'
            : H.txt(v[k[0]]);
        return '<td class="fin4-cel fin4-c-' + k[0] + (num ? ' fin4-n' : '') + (b ? ' fin4-bloq' : '') + (k[0] === 'glosa' && !z.nueva && f.banco !== 'esperando' ? ' fin4-tenue' : '') + '" data-r="' + i + '" data-c="' + j + '" data-l="' + k[1] + '"' + (ed && !b ? '' : ' aria-readonly="true"') + '>' +
          '<span class="fin4-v' + (num ? '' : tono) + extra + (ph[k[0]] ? ' fin5-con-ph' : '') + '" data-ph="' + H.txt(ph[k[0]] || '') + '">' + contenido + '</span></td>';
      }).join('') +
      '<td class="fin4-n fin4-saldo" data-l="Saldo"><span class="fin4-v">' + (z.nueva || f.temp ? '' : H.plata(f.saldo)) + '</span></td>' +
      '<td class="fin4-c-que fin7-estado" data-l="Estado"><span class="fin4-v">' + banco + que + '</span></td></tr>';
  }
  function gruposHtml(d) {
    var g = (d.grupos || []).slice().sort(function (a, b) { var pa = a.decision === 'PENDIENTE' && a.suma ? 0 : 1, pb = b.decision === 'PENDIENTE' && b.suma ? 0 : 1; return pa - pb; });
    var ab = H.gruposAbiertos(d).length;
    return '<section class="fin5-card fin5-grupos fin5-entra" style="--i:4" aria-label="Grupos de fondos"><header class="fin5-card__cab"><h2>Grupos de fondos <button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="grupo" aria-label="¿Qué es un grupo?">?</button></h2>' + (g.length ? '<span class="fin5-pildora fin5-pildora--' + (ab ? 'alerta' : 'suave') + '">' + (ab ? ab + ' por decidir' : g.length) + '</span>' : '') + '</header>' +
      (g.length ? '<p class="fin5-nota">Cada letra junta lo que mandó un cliente y lo que se pagó por él. Si entró lo mismo que salió, está cuadrado y no hay nada que decidir.</p><div class="fin5-grupos__lista">' + g.map(function (x) {
        var pct = x.entra ? x.sale / x.entra * 100 : 100, cuadrado = !x.suma;
        return '<article class="fin5-grupo' + (x.suma < 0 ? ' fin5-grupo--neg' : '') + (cuadrado ? ' fin5-grupo--cuadrado' : x.decision === 'PENDIENTE' ? ' fin5-grupo--abierto' : '') + '" data-letra="' + H.txt(x.letra) + '">' +
          '<div class="fin5-grupo__cab"><span class="fin5-grupo__letra" style="--gh:' + H.tonoGrupo(x.letra) + '">' + H.txt(x.letra) + '</span><div class="fin5-grupo__quien"><b>' + H.txt(x.cliente || 'sin nombre') + '</b><small>' + x.filas + ' fila(s)</small></div>' +
            '<div class="fin5-grupo__sobra"><small>sobra</small><b class="' + (x.suma < 0 ? 'fin2-neg' : '') + '">' + H.plata(x.suma) + '</b></div></div>' +
          '<div class="fin5-progreso" title="Se pagó el ' + Math.round(pct) + '% de lo recibido"><span' + H.crece('g-' + d.periodo + '-' + x.letra, pct, 'width') + '></span></div>' +
          '<div class="fin5-grupo__nums"><span>Entró <b>' + H.plata(x.entra) + '</b></span><span>Salió <b>' + H.plata(x.sale) + '</b></span></div>' +
          (cuadrado ? '<p class="fin5-grupo__ok">' + U.ico('check', 13) + 'Cuadrado: entró lo mismo que salió.</p>'
            : '<label class="fin5-grupo__dec"><span>' + (x.suma < 0 ? 'Se pagó más de lo que mandó (' + H.plata(-x.suma) + '): ¿qué pasa?' : '¿Qué pasa con lo que sobra?') + '</span><select class="fin2-input js-f4-decision" data-letra="' + H.txt(x.letra) + '"' + (H.editable() ? '' : ' disabled') + '>' +
            H.DECIS.map(function (o) { return '<option value="' + o[0] + '"' + (x.decision === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>') +
          (x.otro_mes ? '<small class="fin4-grupo__aviso">' + U.ico('alerta', 13) + ' Tiene filas de otro mes' + (x.remanente_excel !== null ? ': según el Excel sobran ' + H.plata(x.remanente_excel) : '') + '.</small>' : '') +
          (x.excel && !cuadrado ? '<small class="fin5-nota">Viene del Excel BANCOS (su fila de cierre decía ' + H.txt(x.decision) + ').</small>' : '') +
        '</article>';
      }).join('') + '</div>' : '<p class="fin5-nota">Pon la misma letra en la columna <b>Grupo</b> a lo que el cliente mandó y a lo que se pagó por él (la fórmula de UNITARIO, sin fórmulas). Lo que sobra se calcula solo y tú eliges qué pasa con eso.</p>') + '</section>';
  }

  // ---- selección y edición, como en una planilla ----------------------------------------
  function td(r, c) { return H.x_.raiz().querySelector('.fin4-hoja td.fin4-cel[data-r="' + r + '"][data-c="' + c + '"]'); }
  function seleccionar(r, c, sinScroll) {
    var l = H.lineas(); if (!l.length) return;
    var antes = H.est_.sel.r, deNueva = l[antes] && l[antes].nueva;
    var viejo = H.x_.raiz().querySelector('.fin4-hoja td.fin4-sel'); if (viejo) viejo.classList.remove('fin4-sel');
    H.est_.sel = { r: Math.max(0, Math.min(l.length - 1, r)), c: Math.max(0, Math.min(H.COLS.length - 1, c)) };
    var el = td(H.est_.sel.r, H.est_.sel.c);
    if (el) { el.classList.add('fin4-sel'); if (!sinScroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    marcarGrupo(l[H.est_.sel.r] && l[H.est_.sel.r].f ? l[H.est_.sel.r].f.grupo : '');
    ayuda();
    // Al salir de la fila nueva con fecha y monto, se guarda (como al bajar en el Excel).
    if (deNueva && !(l[H.est_.sel.r] && l[H.est_.sel.r].nueva) && listo()) guardarNueva();
  }
  function marcarGrupo(letra) {
    var raiz = H.x_.raiz();
    Array.prototype.forEach.call(raiz.querySelectorAll('.fin5-mismo-grupo'), function (e) { e.classList.remove('fin5-mismo-grupo'); });
    if (!letra) return;
    Array.prototype.forEach.call(raiz.querySelectorAll('tr[data-grupo="' + letra + '"], .fin5-grupo[data-letra="' + letra + '"]'), function (e) { e.classList.add('fin5-mismo-grupo'); });
  }
  // La línea de ayuda dice qué falta en la fila elegida y ofrece lo que se puede hacer con ella.
  function ayuda() {
    var el = H.x_.raiz().querySelector('.js-f4-ayuda'); if (!el) return;
    var acc = H.x_.raiz().querySelector('.js-f5-acc-fila');
    var z = H.lineas()[H.est_.sel.r]; if (!z) { el.textContent = ''; if (acc) acc.innerHTML = ''; return; }
    if (H.est_.mensaje && Date.now() < H.est_.mensaje.hasta) { el.innerHTML = '<span class="fin5-ayuda-ok">' + U.ico('check', 13) + H.txt(H.est_.mensaje.t) + '</span>'; }
    else {
      var campo = H.COLS[H.est_.sel.c][0];
      var t = '';
      if (z.nueva) t = listo() ? 'Lista: Enter (o bajar) la guarda.' + (H.est_.borrador.fecha ? '' : ' Va con fecha ' + H.corta(fechaDefecto()) + '.') : 'Fila nueva: el día (o Enter para ' + H.corta(fechaDefecto()) + '), el nombre, la OBS y el monto. Ctrl+D copia la celda de arriba.';
      else if (z.f.temp) t = 'Guardando esta fila…';
      else {
        var f = z.f;
        if (f.banco === 'falta' && f.sug_doc) t = f.sug_doc.fuente + ': ' + f.sug_doc.motivo + '.' + (f.sug_doc.nombre ? ' Tócalo en «Qué es» para aceptarlo (o Enter en Nombre).' : '');
        else if (f.banco === 'falta') { var sg = sugerirNombre(f); t = 'El banco trae este movimiento y nadie lo anotó: escribe quién es y la OBS.' + (sg ? ' Sugerido: ' + sg + ' (Enter en Nombre).' : ''); }
        else if (H.faltaDe(f)) { var q = H.faltaDe(f), sp = q.tipo === 'plan' ? sugerirPlan(f) : ''; t = q.tipo === 'plan' ? 'Es un gasto de la empresa y le falta el plan de cuenta: escribe en qué se gastó (Sueldos, Comisión Banco, Caja Chica…).' + (sp ? ' Sugerido: ' + sp + ' (Enter en Plan de cuenta).' : '') : q.tipo === 'obs' ? 'Le falta la OBS (de quién es el dinero): A = ABONO, R = ABONO RENTA, I = IVA, M = IMPOSICIONES, S = SALDO, P = PENDIENTE.' + (f.grupo ? ' Está en el grupo ' + f.grupo + ': usa la misma OBS de las otras filas del grupo.' : '') : 'Le falta el nombre: el cliente, o el gasto (ARRIENDO, SUELDO…).'; }
        else if (f.sug_fact && !f.fact && (campo === 'fact' || campo === 'monto' || campo === 'nombre')) t = (f.sug_fact.certeza === 'alta' ? 'Factura sugerida: ' : 'Posible factura: ') + f.sug_fact.motivo + '. En «N° factura», Enter la acepta.';
        else if (f.banco === 'esperando') t = 'Anotada: falta que llegue en la cartola para comprobarla.';
        else t = f.que.t + (f.cliente ? ' · ' + f.cliente : '') + (f.plan ? ' · ' + f.plan : '') + (f.glosa ? ' · banco: ' + f.glosa : '');
        if (bloqueada(z, campo)) t += ' La fecha, el monto y el detalle vienen del banco.';
      }
      el.textContent = t;
    }
    // Pasar una fila del banco al mes vecino (lo contabilizado al día siguiente del cierre).
    if (acc) {
      var g = z.f && !z.f.temp && z.f.banco !== 'esperando' && H.editable() ? z.f : null;
      var of = H.est_.oferta && Date.now() < H.est_.oferta.hasta ? '<button type="button" class="fin5-mini fin5-mini--acento js-f5-oferta">' + U.ico('copiar', 13) + 'Poner «' + H.txt(H.est_.oferta.plan) + '» en ' + H.est_.oferta.ids.length + ' parecida(s)</button>' : '';
      acc.innerHTML = of + (!g ? '' : g.movida ? '<button type="button" class="fin5-mini js-f5-mover" data-id="' + H.txt(g.id) + '" data-p="">' + U.ico('calendario', 13) + 'Volver a su mes</button>'
        : '<button type="button" class="fin5-mini js-f5-mover" data-id="' + H.txt(g.id) + '" data-p="' + mesVecino(H.est_.periodo, -1) + '" title="Es del mes anterior">← ' + H.txt(H.mesCorto(mesVecino(H.est_.periodo, -1))) + '</button>' +
          '<button type="button" class="fin5-mini js-f5-mover" data-id="' + H.txt(g.id) + '" data-p="' + mesVecino(H.est_.periodo, 1) + '" title="Es del mes siguiente">' + H.txt(H.mesCorto(mesVecino(H.est_.periodo, 1))) + ' →</button>');
    }
  }
  function valorCrudo(z, campo) {
    if (z.nueva) { var b = H.est_.borrador; if (campo === 'fecha') return b.fecha ? H.corta(b.fecha) : ''; if (campo === 'monto') return b.monto ? String(b.monto) : ''; return b[campo] || ''; }
    var f = z.f;
    if (campo === 'fecha') return H.corta(f.fecha);
    if (campo === 'monto') return String(f.monto);
    return f[campo] || '';
  }
  function editar(inicial) {
    if (!H.editable()) return;
    var z = H.lineas()[H.est_.sel.r], campo = H.COLS[H.est_.sel.c][0], cel = td(H.est_.sel.r, H.est_.sel.c);
    if (!z || !cel) return;
    if (bloqueada(z, campo)) { avisoCelda(cel, z.f && z.f.temp ? 'Esta fila se está guardando.' : 'La fecha, el monto y el detalle vienen del banco: no se cambian aquí.'); return; }
    cel.insertAdjacentHTML('beforeend', '<input class="fin4-editor" autocomplete="off" spellcheck="false" aria-label="' + H.txt(H.COLS[H.est_.sel.c][1]) + '" aria-autocomplete="list"' + (campo === 'monto' ? ' inputmode="decimal"' : '') + '>');
    var inp = cel.querySelector('.fin4-editor');
    var valor = inicial !== undefined ? inicial : valorCrudo(z, campo);
    // Nombre de una fila del banco sin anotar: se propone quién es (del detalle del banco), listo para aceptar con Enter.
    if (inicial === undefined && campo === 'nombre' && !valor && z.f && z.f.banco === 'falta') valor = sugerirNombre(z.f);
    if (inicial === undefined && campo === 'plan' && !valor && z.f) valor = sugerirPlan(z.f);
    if (inicial === undefined && campo === 'fact' && !valor && z.f && z.f.sug_fact) valor = z.f.sug_fact.fact;
    inp.value = valor;
    H.est_.editando = { r: H.est_.sel.r, c: H.est_.sel.c, inp: inp };
    inp.focus(); if (inicial === undefined) inp.select();
    inp.addEventListener('input', function () { if (H.ac_) H.ac_.i = -1; abrirAc(true); });
    abrirAc(true);
  }
  function cancelar() { var e = H.est_.editando; cerrarAc(); if (!e) return; H.est_.editando = null; if (e.inp.parentNode) e.inp.parentNode.removeChild(e.inp); }
  // Lee lo escrito en una celda; devuelve el valor para el servidor o null si no se entiende (con aviso en la celda).
  function interpretar(campo, v, cel) {
    if (campo === 'fecha') { if (!v) return ''; var d = H.leerFecha(v, H.est_.periodo); if (!d) { avisoCelda(cel, 'Escribe el día (12) o la fecha (12-10).'); return null; } return d; }
    if (campo === 'monto') { if (!v) return ''; var m = H.leerMonto(v); if (m === null || m === 0) { avisoCelda(cel, 'Escribe el monto: 450.000 si entró, -450.000 si salió.'); return null; } return m; }
    if (campo === 'obs') { var o = v.toUpperCase().trim(); if (H.ATAJO_OBS[o]) o = H.ATAJO_OBS[o]; var hit = (H.est_.datos.listas.obs || []).filter(function (x) { return x.indexOf(o) === 0; }); if (o && hit.length === 1) o = hit[0]; if (o && (H.est_.datos.listas.obs || []).indexOf(o) === -1) { avisoCelda(cel, 'La OBS es una de estas: ' + H.est_.datos.listas.obs.join(', ') + '.'); return null; } return o; }
    if (campo === 'nombre' || campo === 'grupo') return v.toUpperCase().replace(/\s+/g, ' ');
    if (campo === 'plan') { var p = planDelCatalogo(v); return p || v; }
    return v;
  }
  function planDelCatalogo(v) {
    var n = String(v || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    var l = (H.est_.datos.listas.planes_ingreso || []).concat(H.est_.datos.listas.planes_egreso || [], H.est_.datos.listas.planes_fondos || []);
    return l.filter(function (p) { return p.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === n; })[0] || '';
  }
  function mover(r, c, hacia) {
    var l = H.lineas();
    if (hacia === 'abajo') seleccionar(r + 1, c);
    else if (hacia === 'derecha') { if (c >= H.COLS.length - 1) seleccionar(Math.min(r + 1, l.length - 1), 0); else seleccionar(r, c + 1); }
    else if (hacia === 'izquierda') seleccionar(r, c - 1);
    else seleccionar(r, c);
  }
  function confirmar(hacia) {
    var e = H.est_.editando; if (!e) return;
    var z = H.lineas()[e.r], campo = H.COLS[e.c][0], crudo = e.inp.value.trim();
    var antes = valorCrudo(z, campo), cel = td(e.r, e.c);
    cancelar();
    // Fila nueva: Enter en una fecha vacía usa la fecha propuesta.
    if (z && z.nueva && campo === 'fecha' && !crudo && hacia === 'abajo' && !H.est_.borrador.fecha) crudo = H.corta(fechaDefecto());
    if (crudo === antes) { if (z && z.nueva && hacia === 'abajo' && listo()) { guardarNueva(); return; } mover(e.r, e.c, hacia); return; }
    var v = interpretar(campo, crudo, cel);
    if (v === null) { seleccionar(e.r, e.c); editar(crudo); return; }
    if (!z) return;
    if (z.nueva) {
      var b = H.est_.borrador;
      if (v === '') delete b[campo]; else b[campo] = v;
      if (campo === 'fecha' && v) H.est_.ultimaFecha = v;
      if (campo === 'nombre' && v) { var hecho = completarDesdeMemoria(v, b, b, b.monto); if (hecho) mensaje('Como la última vez: ' + hecho); }
      repintarFila(e.r);
      // Se guarda al terminar la fila (Enter o salir de la última columna), no a mitad: así el nombre y la OBS van juntos.
      if (listo() && (hacia === 'abajo' || (hacia === 'derecha' && e.c >= H.COLS.length - 1))) { guardarNueva(); return; }
      mover(e.r, e.c, hacia); return;
    }
    // Pinta lo escrito de inmediato y guarda en orden (cola); si el servidor no lo acepta, vuelve atrás.
    var f = z.f, campos = {}; campos[campo] = v;
    if (campo === 'nombre' && v) { var h2 = completarDesdeMemoria(v, f, campos, f.monto); if (h2) mensaje('Como la última vez: ' + h2); }
    var previo = {}; Object.keys(campos).forEach(function (k) { previo[k] = f[k]; f[k] = campos[k]; });
    repintarFila(e.r);
    Object.keys(campos).forEach(function (k) { var c2 = td(e.r, colDe(k)); if (c2) c2.classList.add('fin5-guardando'); });
    mover(e.r, e.c, hacia);
    encolar(function () {
      return H.x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: campos }).then(function (r) {
        if (!r || !r.ok) {
          Object.keys(previo).forEach(function (k) { f[k] = previo[k]; });
          if (r && r.boveda_cerrada) { H.rescateDe_().cambios.push({ id: f.id, campos: campos, campo: Object.keys(campos).join(', '), texto: Object.keys(campos).map(function (k) { return campos[k]; }).join(' · '), quien: f.nombre || f.glosa || '', fecha: f.fecha }); return; }
          H.error(r, 'No se pudo guardar.'); return;
        }
        if (r.data && r.data.version !== undefined) f.version = r.data.version;
        H.est_.guardados.push(f.id);
      });
    });
    if (campo === 'plan' && v && f.monto < 0) ofrecerParecidas(f, v);
  }
  function colDe(campo) { for (var i = 0; i < H.COLS.length; i++) if (H.COLS[i][0] === campo) return i; return -1; }
  // La fila nueva se guarda en segundo plano: aparece de inmediato (en gris, «guardando…») y la siguiente queda lista.
  function guardarNueva() {
    var b = H.est_.borrador;
    if (!listo()) return;
    if (!b.fecha) b.fecha = fechaDefecto();
    if (b.fecha.slice(0, 7) !== H.est_.periodo) H.x_.aviso('La fecha es de otro mes (' + H.mesLargo(b.fecha.slice(0, 7)) + '): la fila quedará en ese mes.', 'alerta');
    H.est_.ultimaFecha = b.fecha;
    var tmp = { id: 'tmp-' + Date.now(), temp: true, fecha: b.fecha, monto: b.monto, nombre: b.nombre || '', obs: b.obs || '', plan: b.plan || '', grupo: b.grupo || '', fact: b.fact || '', glosa: b.glosa || '', banco: 'esperando', que: { k: 'rev', t: '' } };
    H.est_.temporales = (H.est_.temporales || []).concat([tmp]);
    H.est_.borrador = {};
    var campos = Object.assign({}, b);
    repintarHoja();
    seleccionar(H.lineas().length - 1, campos.fecha ? 1 : 0, false);
    encolar(function () {
      return H.x_.api('finanzasHojaGuardar', { cuenta_ref: H.est_.cuenta, campos: campos }).then(function (r) {
        if (!r || !r.ok) {
          H.est_.temporales = (H.est_.temporales || []).filter(function (t) { return t !== tmp; });
          // La bóveda se cerró mientras se guardaba: la fila va al rescate (se ofrece al volver a entrar).
          if (r && r.boveda_cerrada) { H.rescateDe_().filas.push(campos); return; }
          if (!Object.keys(H.est_.borrador).length) H.est_.borrador = campos;
          H.error(r, 'No se pudo anotar la fila.'); repintarHoja(); return;
        }
        if (r.data.en_banco) mensaje('Anotada y unida con su movimiento del banco');
        H.est_.guardados.push(r.data.id);
        if (campos.fecha.slice(0, 7) !== H.est_.periodo) { H.est_.periodo = campos.fecha.slice(0, 7); H.est_.irAlMes = true; }
      });
    });
  }
  function repintarHoja() {
    var tb = H.x_.raiz().querySelector('.fin4-hoja tbody'); if (!tb) return;
    var ed = H.editable();
    tb.innerHTML = cuerpoHoja(ed);
    seleccionar(H.est_.sel.r, H.est_.sel.c, true);
  }
  // Repinta una sola fila (lo escrito se ve al instante, sin tocar el resto de la hoja).
  function repintarFila(i) {
    var tb = H.x_.raiz().querySelector('.fin4-hoja tbody'), z = H.lineas()[i]; if (!tb || !z) return;
    var tr = tb.querySelector('tr.fin4-fila[data-i="' + i + '"]'); if (!tr) { repintarHoja(); return; }
    var t = document.createElement('tbody'); t.innerHTML = filaHtml(z, i, H.editable());
    tr.parentNode.replaceChild(t.firstElementChild, tr);
    if (H.est_.sel.r === i) { var el = td(i, H.est_.sel.c); if (el) el.classList.add('fin4-sel'); }
  }
  // Aplica el filtro y la búsqueda sin recargar: las filas visibles se repintan y los chips se marcan.
  function filtrar(escribiendo) {
    if (H.est_.editando) cancelar();
    Array.prototype.forEach.call(H.x_.raiz().querySelectorAll('.js-f5-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === H.est_.filtro)); });
    H.est_.sel.r = 0;
    var c = H.cuerpoPlanilla(); if (c) reemplazarEn(c, '.fin5-guia', H.guiaHtml(H.est_.datos));
    repintarHoja();
    if (!escribiendo) { var env = H.x_.raiz().querySelector('.fin4-hoja-env'); if (env) env.scrollTop = 0; }
  }
  function borrarCelda() {
    if (!H.editable()) return;
    var z = H.lineas()[H.est_.sel.r], campo = H.COLS[H.est_.sel.c][0];
    if (!z) return;
    if (z.nueva) { delete H.est_.borrador[campo]; repintarFila(H.est_.sel.r); return; }
    if (z.f.temp || z.f.banco === 'falta') return;
    if (campo === 'fecha' || campo === 'monto') {
      var f = z.f;
      U.confirmar({ titulo: f.banco === 'esperando' ? '¿Borrar esta fila?' : '¿Borrar lo anotado en esta fila?', texto: H.corta(f.fecha) + ' · ' + H.plata(f.monto) + (f.nombre ? ' · ' + f.nombre : '') + (f.banco === 'esperando' ? '' : '. El movimiento del banco queda «falta anotar».'), boton: 'Borrar', peligro: true }).then(function (si) {
        if (!si) return;
        encolar(function () { return H.x_.api('finanzasHojaBorrar', { id: f.id, expected_version: f.version }).then(function (r) { if (!r || !r.ok) H.error(r, 'No se pudo borrar.'); else mensaje('Borrado'); }); });
      });
      return;
    }
    if (bloqueada(z, campo) || !z.f[campo]) return;
    var campos = {}; campos[campo] = '';
    var g = z.f, previo = g[campo]; g[campo] = ''; repintarFila(H.est_.sel.r);
    encolar(function () { return H.x_.api('finanzasHojaGuardar', { id: g.id, expected_version: g.version, campos: campos }).then(function (r) { if (!r || !r.ok) { g[campo] = previo; H.error(r, 'No se pudo borrar.'); return; } if (r.data && r.data.version !== undefined) g.version = r.data.version; H.est_.guardados.push(g.id); }); });
  }

  // ---- guardar en orden, sin recargar la página --------------------------------------------------------
  // Cada cambio entra a una cola: se manda con la versión que dejó el anterior (no choca consigo mismo) y, cuando la
  // cola queda vacía, se piden los datos una vez y se cambian solo las filas y cifras que cambiaron.
  H.cola_ = Promise.resolve(); var enCola_ = 0;
  function encolar(fn) {
    enCola_++; estadoGuardado();
    H.cola_ = H.cola_.then(fn).catch(function () { /* el error ya se mostró */ }).then(function () {
      enCola_--; estadoGuardado();
      if (!enCola_) {
        var ids = H.est_.guardados.splice(0);
        if (H.est_.irAlMes) { H.est_.irAlMes = false; H.ver(H.x_); return; }
        H.recargar(null, undefined, ids);
      }
    });
    return H.cola_;
  }
  function estadoGuardado() {
    var el = H.x_ && H.x_.raiz() && H.x_.raiz().querySelector('.js-f5-guardado'); if (!el) return;
    clearTimeout(el._t);
    if (enCola_) { el.className = 'fin5-guardado fin5-guardado--on js-f5-guardado'; el.innerHTML = '<i class="fin5-giro"></i>Guardando…'; return; }
    el.className = 'fin5-guardado fin5-guardado--ok js-f5-guardado'; el.innerHTML = U.ico('check', 13) + 'Guardado';
    el._t = setTimeout(function () { el.className = 'fin5-guardado js-f5-guardado'; el.innerHTML = ''; }, 1800);
  }
  // Cambia en la página solo lo que cambió: cifras de arriba, chips, banco, grupos y las filas distintas.
  function parchar(destellar) {
    var c = H.cuerpoPlanilla(), d = H.est_.datos; if (!c) return;
    // Si lo filtrado ya no tiene filas (se completó lo último), se vuelve a ver todo en vez de una tabla vacía.
    if (H.est_.filtro !== 'todas' && !d.filas.some(function (f) { return H.pasaFiltro(f); })) { H.est_.filtro = 'todas'; H.est_.sel.r = 0; }
    c.setAttribute('data-quieto', '1');
    [['.fin7-resumen', H.resumenHtml(d)], ['.fin5-mini-env', H.miniHtml(d)], ['.fin5-camino', H.caminoHtml(d)], ['.fin5-guia', H.guiaHtml(d)], ['.fin5-kpis', H.kpisHtml(d)], ['.fin5-chips', chipsHtml(d)], ['.fin5-banco', H.bancoHtml(d)], ['.fin5-paso-env', pasoHtml(d)], ['.fin5-grupos', gruposHtml(d)]].forEach(function (x) { reemplazarEn(c, x[0], x[1]); });
    var bm = c.querySelector('.js-f5-barra-mes'); if (bm) bm.textContent = H.mesLargo(d.periodo) + ' · ' + d.filas.length + ' fila(s)';
    var tb = c.querySelector('.fin4-hoja tbody');
    if (tb) {
      var ed = H.editable(), l = H.lineas(), viejas = Array.prototype.slice.call(tb.querySelectorAll('tr.fin4-fila'));
      var mismas = !tb.querySelector('.fin5-sin') && viejas.length === l.length && l.every(function (z, i) { return (viejas[i].getAttribute('data-id') || '') === (z.f ? z.f.id : ''); });
      if (!mismas) tb.innerHTML = cuerpoHoja(ed);
      else l.forEach(function (z, i) {
        if (H.est_.editando && H.est_.editando.r === i) return; // no se pisa la celda que se está escribiendo
        var html = filaHtml(z, i, ed), t = document.createElement('tbody'); t.innerHTML = html;
        var nueva = t.firstElementChild;
        if (viejas[i].getAttribute('data-firma') !== nueva.getAttribute('data-firma')) viejas[i].parentNode.replaceChild(nueva, viejas[i]);
      });
      (destellar || []).forEach(function (id) { var tr = tb.querySelector('tr[data-id="' + id + '"]'); if (tr) { tr.classList.remove('fin5-destello'); void tr.offsetWidth; tr.classList.add('fin5-destello'); } });
    }
    H.x_.aplicarCapacidades(c);
    H.activar(c);
    H.observarResumen();
    H.celebrar(d);
  }
  function reemplazarEn(cont, sel, html) {
    var el = cont.querySelector(sel); if (!el) return;
    var t = document.createElement('div'); t.innerHTML = html;
    if (t.firstElementChild) el.parentNode.replaceChild(t.firstElementChild, el);
  }
  function mensaje(t) { H.est_.mensaje = { t: t, hasta: Date.now() + 3500 }; ayuda(); setTimeout(function () { if (H.est_.mensaje && Date.now() >= H.est_.mensaje.hasta) { H.est_.mensaje = null; ayuda(); } }, 3600); }
  // Un error en una celda se muestra en ella (sacudida y mensaje) en vez de un aviso flotante.
  function avisoCelda(cel, t) {
    if (cel) { cel.classList.remove('fin5-err'); void cel.offsetWidth; cel.classList.add('fin5-err'); }
    var el = H.x_.raiz().querySelector('.js-f4-ayuda'); if (el) el.innerHTML = '<span class="fin5-ayuda-err">' + U.ico('alerta', 13) + H.txt(t) + '</span>';
  }

  // ---- la fila nueva: fecha propuesta, lista para guardar, lo de la última vez -----------------------------
  function fechaDefecto() {
    if (H.est_.ultimaFecha && H.est_.ultimaFecha.slice(0, 7) === H.est_.periodo) return H.est_.ultimaFecha;
    var fs = (H.est_.datos && H.est_.datos.filas || []).map(function (f) { return f.fecha; }).filter(function (f) { return f && f.slice(0, 7) === H.est_.periodo; }).sort();
    if (fs.length) return fs[fs.length - 1];
    return H.hoy().slice(0, 7) === H.est_.periodo ? H.hoy() : H.est_.periodo + '-01';
  }
  function listo() { var b = H.est_.borrador || {}; return !!(b.monto && (b.fecha || b.nombre || b.obs)); }
  // Al escribir un nombre conocido, la OBS y el plan vacíos se completan como la última vez (si el sentido calza).
  function completarDesdeMemoria(nombre, actual, campos, monto) {
    var m = ((H.est_.datos && H.est_.datos.listas.memoria) || {})[H.norm(nombre).replace(/\s+/g, ' ').trim()];
    if (!m) return '';
    if (monto && m.signo && (monto < 0 ? -1 : 1) !== m.signo) return '';
    var hecho = [];
    if (!actual.obs && m.obs) { campos.obs = m.obs; hecho.push(m.obs); }
    if (!actual.plan && m.plan) { campos.plan = m.plan; hecho.push(m.plan); }
    return hecho.join(' · ');
  }
  // Quién es un movimiento del banco sin anotar: el pagador del detalle del banco o el nombre de la glosa, llevado al
  // nombre corto que ya se usa en la planilla si lo hay.
  function sugerirNombre(f) {
    if (f.sug_doc && f.sug_doc.nombre) return f.sug_doc.nombre; // con respaldo: historial de pagos o transferencias del BCI
    var base = f.quien_banco || (/(?:TRANSFER(?:ENCIA)?\s+(?:RECIBIDA\s+)?DE|ENVIADA\s+A|ABONO\s+TERCEROS\s+[\dK.\-]+)\s+(.+)$/i.exec(f.glosa || '') || [])[1] || '';
    base = H.norm(base).replace(/[^A-Z0-9 ]/g, ' ').replace(/\b(SPA|LTDA|LIMITADA|EIRL|S A)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (base.length < 3) return '';
    var k = base.slice(0, Math.min(10, base.length));
    var nombres = (H.est_.datos.listas.nombres || []);
    var hit = nombres.filter(function (n) { return H.norm(n.n).indexOf(k) === 0 || H.norm(n.quien).indexOf(k) === 0; })[0];
    return hit ? hit.n : base.split(' ').slice(0, 3).join(' ');
  }
  // Ctrl+D: copia la celda de la fila de arriba (como rellenar hacia abajo en Excel).
  function copiarArriba() {
    if (!H.editable() || H.est_.editando) return;
    var l = H.lineas(), z = l[H.est_.sel.r], arriba = l[H.est_.sel.r - 1], campo = H.COLS[H.est_.sel.c][0];
    if (!z || !arriba || !arriba.f || bloqueada(z, campo)) return;
    var v = valorCrudo(arriba, campo); if (!v) return;
    editar(v); confirmar();
  }

  // ---- autocompletar al escribir (nombres, OBS, planes y grupos) -------------------------------------------
  H.ac_ = null;
  function opcionesAc(campo, q, z) {
    var d = H.est_.datos, L = d.listas, nq = H.norm(q).replace(/\s+/g, ' ').trim();
    var monto = z && z.f ? z.f.monto : H.est_.borrador.monto, obs = z && z.f ? z.f.obs : H.est_.borrador.obs;
    var lista = [];
    if (campo === 'nombre') {
      var mem = L.memoria || {}, vistos = {};
      (L.nombres || []).forEach(function (n) { vistos[H.norm(n.n)] = 1; lista.push({ v: n.n, sub: n.quien, mem: mem[H.norm(n.n)] }); });
      Object.keys(mem).forEach(function (k) { if (!vistos[k]) lista.push({ v: k, sub: '', mem: mem[k] }); });
      if (!nq) {
        var sg = z && z.f && z.f.banco === 'falta' ? sugerirNombre(z.f) : '';
        lista = lista.filter(function (o) { return o.mem; }).sort(function (a, b) { return String(b.mem.fecha).localeCompare(String(a.mem.fecha)); }).slice(0, 6);
        if (sg) lista.unshift({ v: sg, sub: 'según el banco', sugerido: true, mem: mem[H.norm(sg)] });
        return lista;
      }
    } else if (campo === 'obs') {
      var letra = {}; Object.keys(H.ATAJO_OBS).forEach(function (k) { letra[H.ATAJO_OBS[k]] = k; });
      lista = (L.obs || []).map(function (o) { return { v: o, sub: H.AYUDA_OBS[o] || '', tecla: letra[o] }; });
      if (nq.length === 1 && H.ATAJO_OBS[nq]) return lista.filter(function (o) { return o.v === H.ATAJO_OBS[nq]; }).concat(lista.filter(function (o) { return o.v !== H.ATAJO_OBS[nq]; }));
      if (!nq) return lista;
    } else if (campo === 'plan') {
      var fondos = /^(IVA|IMPOSICIONES|SALDO|PENDIENTE)$/.test(obs || '');
      var l = fondos ? L.planes_fondos : monto < 0 ? L.planes_egreso : monto > 0 ? L.planes_ingreso : (L.planes_ingreso || []).concat(L.planes_egreso || []);
      lista = (l || []).map(function (p) { return { v: p, sub: fondos ? 'fondos del cliente' : monto < 0 ? 'gasto' : monto > 0 ? 'ingreso' : '' }; });
      var sp = z && z.f ? sugerirPlan(z.f) : '';
      if (sp) { lista = lista.filter(function (o) { return H.norm(o.v) !== H.norm(sp); }); lista.unshift({ v: sp, sub: 'sugerido para esta fila', sugerido: true }); }
      if (!nq) return lista.slice(0, 10);
    } else if (campo === 'grupo') {
      var gs = (d.grupos || []).map(function (g) { return { v: g.letra, sub: (g.cliente || 'sin nombre') + ' · ' + g.filas + ' fila(s) · sobra ' + H.plata(g.suma) }; });
      var usadas = gs.map(function (g) { return g.v; }), libre = ''; for (var n = 0; n < 702 && !libre; n++) if (usadas.indexOf(H.letraGrupo(n)) === -1) libre = H.letraGrupo(n);
      if (libre) gs.unshift({ v: libre, sub: 'grupo nuevo (la siguiente letra libre)' });
      lista = gs;
      if (!nq) return lista;
    } else return [];
    var pts = function (o) { var n = H.norm(o.v), s = H.norm(o.sub || ''); return n.indexOf(nq) === 0 ? 0 : (' ' + n).indexOf(' ' + nq) !== -1 ? 1 : n.indexOf(nq) !== -1 ? 2 : s.indexOf(nq) !== -1 ? 3 : 9; };
    return lista.map(function (o) { o.p = pts(o); return o; }).filter(function (o) { return o.p < 9; })
      .sort(function (a, b) { return a.p - b.p || ((b.mem && b.mem.veces) || 0) - ((a.mem && a.mem.veces) || 0) || a.v.localeCompare(b.v); }).slice(0, 8);
  }
  // Lo que se va entendiendo al escribir una fecha o un monto.
  function pistaAc(campo, q) {
    q = String(q || '').trim();
    if (campo === 'fecha') { if (!q) return 'Enter = ' + H.corta(fechaDefecto()); var f = H.leerFecha(q, H.est_.periodo); return f ? '→ ' + Number(f.slice(8)) + ' de ' + H.MESES_[Number(f.slice(5, 7)) - 1] + ' ' + f.slice(0, 4) : 'Escribe el día (12) o la fecha (12-07)'; }
    if (campo === 'monto') { if (!q) return '450.000 si entró · −450.000 si salió'; var m = H.leerMonto(q); return m ? (m > 0 ? '↓ entra ' : '↑ sale ') + H.plata(m) : 'Solo números (puntos y signo menos)'; }
    return '';
  }
  function marcar(v, q) {
    var nq = H.norm(q).trim(); if (!nq) return H.txt(v);
    var i = H.norm(v).indexOf(nq); if (i === -1) return H.txt(v);
    return H.txt(v.slice(0, i)) + '<mark>' + H.txt(v.slice(i, i + nq.length)) + '</mark>' + H.txt(v.slice(i + nq.length));
  }
  function abrirAc(nuevo) {
    var e = H.est_.editando; if (!e) { cerrarAc(); return; }
    var campo = H.COLS[e.c][0], z = H.lineas()[e.r], q = e.inp.value;
    var items = opcionesAc(campo, q, z), pista = pistaAc(campo, q);
    if (!items.length && !pista) { cerrarAc(); return; }
    if (!H.ac_) {
      var el = document.createElement('div'); el.className = 'fin5-ac'; el.setAttribute('role', 'listbox'); document.body.appendChild(el);
      H.ac_ = { el: el, i: -1, items: [] };
      el.addEventListener('mousedown', function (ev) { var it = ev.target.closest('[data-k]'); ev.preventDefault(); if (it) elegirAc(+it.dataset.k, 'derecha'); });
    }
    H.ac_.items = items; H.ac_.campo = campo;
    // Se marca la mejor opción cuando es inequívoca: Enter la acepta. En el nombre solo si lo escrito es su comienzo.
    if (nuevo || H.ac_.i >= items.length) {
      var nq = H.norm(q).trim();
      H.ac_.i = !items.length ? -1 : (campo === 'obs' || campo === 'plan' || campo === 'grupo') && nq ? 0 : campo === 'nombre' && (items[0].sugerido && !nq || nq.length >= 2 && H.norm(items[0].v).indexOf(nq) === 0) ? 0 : -1;
    }
    H.ac_.el.innerHTML = (pista ? '<div class="fin5-ac__pista">' + H.txt(pista) + '</div>' : '') + items.map(function (o, k) {
      var tag = o.tecla ? '<kbd>' + o.tecla + '</kbd>' : o.mem && campo === 'nombre' ? '<span class="fin5-ac__mem">' + H.txt(o.mem.obs + (o.mem.plan ? ' · ' + o.mem.plan : '')) + '</span>' : '';
      return '<div class="fin5-ac__op' + (k === H.ac_.i ? ' fin5-ac__op--sel' : '') + (o.sugerido ? ' fin5-ac__op--sug' : '') + '" role="option" data-k="' + k + '" aria-selected="' + (k === H.ac_.i) + '"><div><b>' + marcar(o.v, q) + '</b>' + (o.sub ? '<small>' + H.txt(o.sub) + '</small>' : '') + '</div>' + tag + '</div>';
    }).join('') + (items.length ? '<div class="fin5-ac__pie"><kbd>↑</kbd><kbd>↓</kbd> elegir · <kbd>Enter</kbd> aceptar · <kbd>Esc</kbd> cerrar</div>' : '');
    var r = e.inp.getBoundingClientRect(), alto = H.ac_.el.offsetHeight || 240;
    H.ac_.el.style.minWidth = Math.max(r.width, 280) + 'px';
    H.ac_.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 280) - 8)) + 'px';
    H.ac_.el.style.top = (r.bottom + alto + 8 > window.innerHeight ? Math.max(8, r.top - alto - 6) : r.bottom + 4) + 'px';
    var sel = H.ac_.el.querySelector('.fin5-ac__op--sel'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }
  function cerrarAc() { if (H.ac_) { if (H.ac_.el.parentNode) H.ac_.el.parentNode.removeChild(H.ac_.el); H.ac_ = null; } }
  function elegirAc(k, hacia) { var it = H.ac_ && H.ac_.items[k]; if (!it || !H.est_.editando) return; H.est_.editando.inp.value = it.v; cerrarAc(); confirmar(hacia); }
  function moverAc(n) { if (!H.ac_ || !H.ac_.items.length) return false; H.ac_.i = (H.ac_.i + n + H.ac_.items.length) % H.ac_.items.length; abrirAc(false); return true; }

  // ---- pasar filas del banco a otro mes y abrir cualquier mes ---------------------------------------------------
  function moverFilas(ids, p) {
    if (!ids.length) return;
    encolar(function () {
      return H.x_.api('finanzasHojaMoverMes', { ids: ids, periodo: p }).then(function (r) {
        if (!r || !r.ok) { H.error(r, 'No se pudo mover.'); return; }
        mensaje(p ? r.data.movidas + ' fila(s) pasada(s) a ' + H.mesLargo(p) : 'La fila volvió a su mes');
      });
    });
  }
  function irMes(p) {
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    cerrarMeses();
    H.est_.periodo = p; H.est_.borrador = {}; H.est_.temporales = [];
    if ((H.est_.datos && H.est_.datos.meses || []).indexOf(p) === -1 && (H.est_.extras || []).indexOf(p) === -1) H.est_.extras = (H.est_.extras || []).concat([p]);
    H.x_.contexto({ periodo_hoja: p, meses_extra: H.est_.extras });
    H.ver(H.x_);
  }
  H.pop_ = null;
  function cerrarMeses() { if (H.pop_) { if (H.pop_.el.parentNode) H.pop_.el.parentNode.removeChild(H.pop_.el); H.pop_ = null; } }
  function abrirMeses(btn) {
    if (H.pop_) { cerrarMeses(); return; }
    var con = {}; (H.est_.datos.meses || []).forEach(function (m) { con[m] = 1; });
    var el = document.createElement('div'); el.className = 'fin5-pop-meses'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Abrir otro mes');
    document.body.appendChild(el);
    H.pop_ = { el: el, anio: Number(H.est_.periodo.slice(0, 4)) || Number(H.hoy().slice(0, 4)) };
    function pintarPop() {
      var a = H.pop_.anio, actual = H.est_.periodo, hoyM = H.hoy().slice(0, 7);
      el.innerHTML = '<div class="fin5-pop-meses__cab"><button type="button" class="fin5-mini js-pm-ant" aria-label="Año anterior">‹</button><b>' + a + '</b><button type="button" class="fin5-mini js-pm-sig" aria-label="Año siguiente">›</button></div>' +
        '<div class="fin5-pop-meses__grid">' + H.MESES_.map(function (n, i) {
          var p = a + '-' + ('0' + (i + 1)).slice(-2);
          return '<button type="button" class="fin5-pop-mes js-pm-mes' + (p === actual ? ' fin5-pop-mes--sel' : '') + (p === hoyM ? ' fin5-pop-mes--hoy' : '') + '" data-p="' + p + '">' + H.txt(n.slice(0, 3)) + (con[p] ? '<i title="Con movimientos"></i>' : '') + '</button>';
        }).join('') + '</div><p class="fin5-nota">Elige el mes que quieras anotar, aunque todavía no tenga movimientos. <i class="fin5-pt fin5-pt--acento"></i> con datos.</p>';
    }
    pintarPop();
    var r = btn.getBoundingClientRect();
    el.style.top = (r.bottom + 6) + 'px'; el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 280)) + 'px';
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-pm-ant')) { H.pop_.anio--; pintarPop(); }
      else if (b.classList.contains('js-pm-sig')) { H.pop_.anio++; pintarPop(); }
      else if (b.classList.contains('js-pm-mes')) irMes(b.dataset.p);
    });
    var primero = el.querySelector('.fin5-pop-mes--sel') || el.querySelector('.js-pm-mes'); if (primero) primero.focus();
  }
  // ---- pegar filas copiadas del Excel ---------------------------------------------------
  // Orden del Excel BANCOS (TOTAL · SALDO · FECHA · DETALLE · PLAN · UNITARIO · OBS · DETALLE BANCO) o el de esta hoja.
  function leerPegado(texto) {
    var filas = String(texto || '').replace(/\r/g, '').split('\n').filter(function (s) { return s.trim(); }).map(function (s) { return s.split('\t'); });
    if (!filas.length || filas[0].length < 3) return null;
    var cab = filas[0].map(function (c) { return String(c).trim().toUpperCase(); });
    var out = [], desde = 0, iF;
    if (cab.indexOf('FECHA') !== -1) { desde = 1; iF = cab.indexOf('FECHA'); } else iF = filas[0].findIndex(function (c) { return /[\/\-.]/.test(c) && H.leerFecha(c, H.est_.periodo); });
    if (iF === -1) return null;
    filas.slice(desde).forEach(function (c) {
      var bancos = iF >= 2;
      var f = bancos ? { monto: H.leerMonto(c[iF - 2]), fecha: H.leerFecha(c[iF], H.est_.periodo), alias: c[iF + 1], plan: c[iF + 2], obs: c[iF + 4], glosa: c[iF + 5] }
        : { fecha: H.leerFecha(c[iF], H.est_.periodo), alias: c[iF + 1], obs: c[iF + 2], plan: c[iF + 3], monto: H.leerMonto(c[iF + 4]), grupo: c[iF + 5], fact: c[iF + 6], glosa: c[iF + 7] };
      if (!f.fecha || !f.monto) return;
      var o = String(f.obs || '').trim().toUpperCase();
      f.obs = (H.est_.datos.listas.obs || []).indexOf(o) !== -1 ? o : '';
      f.alias = String(f.alias || '').trim(); f.plan = planDelCatalogo(f.plan) || String(f.plan || '').trim(); f.glosa = String(f.glosa || '').trim();
      out.push(f);
    });
    return out;
  }
  function pegar(texto) {
    var filas = leerPegado(texto);
    if (!filas) { H.x_.aviso('No encuentro la fecha en lo pegado. Copia desde la columna TOTAL hasta DETALLE BANCO del Excel.', 'error'); return; }
    if (!filas.length) { H.x_.aviso('Lo pegado no trae filas con fecha y monto.', 'error'); return; }
    var suma = filas.reduce(function (s, f) { return s + f.monto; }, 0);
    U.confirmar({ titulo: '¿Anotar ' + filas.length + ' fila(s)?', texto: 'Suman ' + H.plata(suma) + '. Las que ya estén en la cartola se unen solas con el banco.', boton: 'Anotar' }).then(function (si) {
      if (!si) return;
      var lotes = []; for (var i = 0; i < filas.length; i += 300) lotes.push(filas.slice(i, i + 300));
      var total = 0, banco = 0;
      lotes.reduce(function (p, l) { return p.then(function (ok) { if (!ok) return false; return H.x_.api('finanzasRegistroAnotar', { cuenta_ref: H.est_.cuenta, filas: l }).then(function (r) { if (!r || !r.ok) { H.error(r, 'No se pudo anotar.'); return false; } total += r.data.anotadas; banco += r.data.en_banco; return true; }); }); }, Promise.resolve(true))
        .then(function () { if (total) H.x_.aviso(total + ' fila(s) anotadas · ' + banco + ' unidas con el banco.', 'exito'); H.recargar(null); });
    });
  }
  function pegarDialogo() {
    var dr = U.drawer({ titulo: 'Pegar filas desde Excel', subtitulo: '<span class="fin2-ayuda">Copia las filas de la planilla BANCOS (desde TOTAL hasta DETALLE BANCO) y pégalas aquí. También puedes pegar directo en la planilla con Ctrl+V.</span>',
      cuerpo: '<div class="fin2-p"><label class="fin2-campo"><span>Filas copiadas</span><textarea class="fin2-input fin4-pegado js-f4-pegado" rows="9" placeholder="Pega aquí (Ctrl+V)"></textarea></label></div>',
      pie: U.boton({ texto: 'Revisar y anotar', icono: 'check', variante: 'primario', clase: 'js-f4-pegado-ok' }) });
    dr.el.querySelector('.js-f4-pegado-ok').addEventListener('click', function () { var t = dr.el.querySelector('.js-f4-pegado').value; dr.cerrar(); pegar(t); });
    dr.el.querySelector('.js-f4-pegado').focus();
  }

  // Lo que usan las otras piezas.
  H.abrirAc = abrirAc;
  H.abrirAyudaCol = abrirAyudaCol;
  H.abrirMeses = abrirMeses;
  H.aceptarDoc = aceptarDoc;
  H.aplicarOferta = aplicarOferta;
  H.atajosHtml = atajosHtml;
  H.borrarCelda = borrarCelda;
  H.cancelar = cancelar;
  H.cerrarAc = cerrarAc;
  H.cerrarAyudaCol = cerrarAyudaCol;
  H.cerrarMeses = cerrarMeses;
  H.colDe = colDe;
  H.compacto = compacto;
  H.configurarPaso = configurarPaso;
  H.confirmar = confirmar;
  H.copiarArriba = copiarArriba;
  H.editar = editar;
  H.elegirAc = elegirAc;
  H.encolar = encolar;
  H.filtrar = filtrar;
  H.filtrosHtml = filtrosHtml;
  H.gruposHtml = gruposHtml;
  H.guardarNueva = guardarNueva;
  H.hojaHtml = hojaHtml;
  H.interpretar = interpretar;
  H.irMes = irMes;
  H.listo = listo;
  H.mensaje = mensaje;
  H.mesVecino = mesVecino;
  H.moverAc = moverAc;
  H.moverFilas = moverFilas;
  H.parchar = parchar;
  H.pasoHtml = pasoHtml;
  H.pegar = pegar;
  H.pegarDialogo = pegarDialogo;
  H.ponerFacturasSugeridas = ponerFacturasSugeridas;
  H.repintarHoja = repintarHoja;
  H.seleccionar = seleccionar;
  H.semanaDetalleHtml = semanaDetalleHtml;
  H.valorCrudo = valorCrudo;
})();
