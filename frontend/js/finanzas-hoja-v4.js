/**
 * finanzas-hoja-v4.js — La planilla del banco de Finanzas, pieza «eventos»: eventos (clic, teclado, pegar) y lo que la planilla publica para el resto de Finanzas.
 *
 * H13 (09-12-2026): la planilla era un solo archivo de 2.269 líneas; se separó en 5 piezas que se cargan
 * en orden (base → vista → tabla → reportes → v4). Comparten un espacio común, H: lo que una pieza usa de
 * otra se escribe H.nombre, y cada pieza publica al final lo suyo que usan las demás. Lo que cambia mientras
 * se usa (la pantalla abierta, el catálogo, lo que se rescata, la cola de guardado y los menús) vive solo en H.
 *
 * finanzas-hoja-v4.js — La planilla del banco (Finanzas v4, 22-10-2026; backend/logica/finanzasHoja.js).
 *
 * Se llena como el Excel BANCOS: una hoja por cuenta y mes, celdas que se escriben con el teclado
 * (Enter, Tab, flechas, Supr) y filas que se pegan desde Excel. Columnas: fecha, nombre, OBS, plan de
 * cuenta, monto (+ entra / − sale), grupo (la letra reemplaza la fórmula de UNITARIO) y N° de factura.
 * Lo que trae la cartola y nadie anotó aparece en naranjo dentro de la misma hoja.
 *
 * Arriba, el resumen como en el Excel (ABONO, ABONO RENTA, gastos, SALDO, PENDIENTE, TOTAL) y el banco.
 * Además, tres reportes que salen solos de la hoja: FLUJO (como SIGECO), saldo por cliente y cobranza.
 */
(function () {
  'use strict';

  var H = window.SigsoFinanzasHojaPiezas || (window.SigsoFinanzasHojaPiezas = {});
  var U = UIv2;

  // =====================================================================================
  //  Eventos
  // =====================================================================================
  var enlazado_ = false;
  function enHoja() { return !!(H.x_ && H.x_.raiz() && H.x_.raiz().querySelector('.fin4-hoja')); }
  function enlazar() {
    if (enlazado_) return; enlazado_ = true;
    var raiz = document.getElementById('modulo-finanzas');
    raiz.addEventListener('click', function (ev) {
      var t = ev.target;
      var b = t.closest('button');
      if (b && b.classList.contains('js-f4-mes')) { if (b.dataset.mes !== H.est_.periodo) H.irMes(b.dataset.mes); return; }
      if (b && b.classList.contains('js-f5-mes-mas')) { H.abrirMeses(b); return; }
      if (b && b.classList.contains('js-f5-col-ayuda')) { ev.stopPropagation(); H.abrirAyudaCol(b); return; }
      if (b && b.classList.contains('js-f5-paso')) { H.irPaso(b.dataset.paso); return; }
      if (b && b.classList.contains('js-f5-revisar')) { H.abrirRevision(); return; }
      if (b && b.classList.contains('js-f5-resolver')) { H.resolverObs(+b.dataset.i); return; }
      if (b && b.classList.contains('js-f5-tour')) { H.tour(true); return; }
      if (b && b.classList.contains('js-f6-elmes')) { H.x_.ir('elmes'); return; }
      if (b && b.classList.contains('js-f6-fichas')) { H.x_.ir('clientes'); return; }
      if (b && b.classList.contains('js-f5-portada')) { H.portada(); return; }
      if (b && b.classList.contains('js-f5-fact-todas')) { H.ponerFacturasSugeridas(); return; }
      if (b && b.classList.contains('js-f5-paso-config')) { H.configurarPaso(); return; }
      if (b && b.classList.contains('js-f5-doc-ok')) { H.aceptarDoc([b.dataset.id]); return; }
      if (b && b.classList.contains('js-f5-doc-todas')) {
        var ids = H.est_.datos.filas.filter(function (f) { return f.banco === 'falta' && f.sug_doc && f.sug_doc.nombre && f.sug_doc.certeza === 'alta'; }).map(function (f) { return f.id; });
        U.confirmar({ titulo: '¿Completar ' + ids.length + ' fila(s)?', texto: 'Cada fila queda anotada con quién es y, cuando es seguro, la OBS, el plan y la factura del SII. Las que queden sin OBS aparecen en «Falta OBS» para que la elijas. Todo se puede corregir después como cualquier fila.', boton: 'Completar' }).then(function (si) { if (si) H.aceptarDoc(ids); });
        return;
      }
      if (b && b.classList.contains('js-f5-arriba')) { var bar = H.x_.raiz().querySelector('.fin5-barra'); if (bar) bar.scrollIntoView({ block: 'start', behavior: H.reducido() ? 'auto' : 'smooth' }); return; }
      if (b && b.classList.contains('js-f7-lado')) { H.abrirLado(!H.PREF_.lado); return; }
      if (b && b.classList.contains('js-f7-totales-btn')) {
        H.PREF_.totales = !H.PREF_.totales; H.guardarPref();
        var tt = H.x_.raiz().querySelector('.js-f7-totales'); if (tt) tt.hidden = !H.PREF_.totales;
        b.setAttribute('aria-expanded', String(!!H.PREF_.totales)); b.textContent = H.PREF_.totales ? 'Ocultar totales y pasos ▴' : 'Ver totales y pasos ▾';
        if (H.PREF_.totales) H.observarResumen();
        return;
      }
      if (b && b.classList.contains('js-f5-pref')) {
        var k = b.dataset.p; H.PREF_[k] = !H.PREF_[k]; H.guardarPref();
        b.setAttribute('aria-pressed', String(!!H.PREF_[k]));
        var env = H.x_.raiz().querySelector('.fin5-planilla-env'); if (env) env.className = 'fin5-planilla-env' + H.prefClases();
        return;
      }
      if (b && b.classList.contains('js-f5-oferta')) { H.aplicarOferta(); return; }
      if (b && b.classList.contains('js-f5-completar')) { if (H.est_.editando) H.confirmar(); H.seleccionar(+b.dataset.i, H.colDe(b.dataset.col)); H.editar(); return; }
      if (b && b.classList.contains('js-f5-mover')) { H.moverFilas([b.dataset.id], b.dataset.p); return; }
      if (b && b.classList.contains('js-f5-ver-ini')) { H.est_.filtro = 'falta'; H.filtrar(); return; }
      if (b && b.classList.contains('js-f5-mover-ini')) {
        var ids = String(b.dataset.ids || '').split(',').filter(Boolean), p = b.dataset.p;
        U.confirmar({ titulo: '¿Pasar ' + ids.length + ' movimiento(s) a ' + H.mesLargo(p) + '?', texto: 'Se verán en la planilla de ' + H.mesLargo(p) + ' (la cartola no cambia). Cada uno se puede devolver a su mes desde la fila.', boton: 'Pasar' }).then(function (si) { if (si) H.moverFilas(ids, p); });
        return;
      }
      if (b && b.classList.contains('js-f4-cargar')) { H.x_.ir('cargas'); return; }
      if (b && b.classList.contains('js-f4-pegar')) { H.pegarDialogo(); return; }
      if (b && b.classList.contains('js-f4-rescate-si')) { H.recuperar(); return; }
      if (b && b.classList.contains('js-f4-rescate-no')) { H.rescate_ = null; H.quitarRescateHtml(); return; }
      if (b && b.classList.contains('js-f4-excel')) { H.descargarExcel(b); return; }
      if (b && b.classList.contains('js-f5-cobvista')) { if (H.rep_.cobVista !== b.dataset.id) { H.rep_.cobVista = b.dataset.id; H.verCobros(H.x_); } return; }
      if (b && b.classList.contains('js-f5-deuda-filtro')) { H.rep_.filtroDeuda = b.dataset.f; Array.prototype.forEach.call(H.x_.raiz().querySelectorAll('.js-f5-deuda-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === H.rep_.filtroDeuda)); }); var tbd = H.x_.raiz().querySelector('.js-f5-deudas'); if (tbd) tbd.innerHTML = H.cuerpoDeudas(); return; }
      if (b && b.classList.contains('js-f5-deuda-nueva')) { H.formDeuda(null); return; }
      if (b && b.classList.contains('js-f5-deuda-excel')) { H.cargarDeudasExcel(); return; }
      var trd = t.closest('.js-f5-deuda'); if (trd) { H.verDeuda(trd.dataset.id); return; }
      var trf = t.closest('.js-f5-pano-ficha'); if (trf) { H.x_.ir('clientes', { cliente_ficha: trf.dataset.id }); return; }
      if (b && b.classList.contains('js-f4-fact')) { H.rep_.facturas = b.dataset.id || H.rep_.facturas; H.verCobros(H.x_); return; }
      if (b && b.classList.contains('js-f5-filtro')) { H.est_.filtro = b.dataset.f; H.filtrar(); return; }
      if (b && b.classList.contains('js-f5-limpiar')) { H.est_.filtro = 'todas'; H.est_.busca = ''; var bi = H.x_.raiz().querySelector('.js-f5-buscar'); if (bi) bi.value = ''; H.filtrar(); return; }
      if (b && b.classList.contains('js-f5-flujo-vista')) { if (H.rep_.flujoVista !== b.dataset.id) { H.rep_.flujoVista = b.dataset.id; H.pintarFlujo(); } return; }
      if (b && b.classList.contains('js-f5-ir-presupuesto')) { H.x_.ir('presupuesto'); return; }
      if (b && b.classList.contains('js-f5-proy-nuevo')) { H.formMetaProyecto(''); return; }
      if (b && b.classList.contains('js-f5-pres-ficha')) { H.formPrestamista(b.dataset.n || ''); return; }
      if (b && b.classList.contains('js-f5-sem')) { H.est_.semSel = Number(b.dataset.i); var dt = H.x_.raiz().querySelector('.js-f5-sem-det'); if (dt && H.est_.datos && H.est_.datos.cuenta_paso) dt.innerHTML = H.semanaDetalleHtml(H.est_.datos.cuenta_paso); Array.prototype.forEach.call(H.x_.raiz().querySelectorAll('.js-f5-sem'), function (y) { y.setAttribute('aria-pressed', String(Number(y.dataset.i) === H.est_.semSel)); }); return; }
      if (b && b.classList.contains('js-f5-proy-meta')) { H.formMetaProyecto(b.dataset.id); return; }
      if (b && b.classList.contains('js-f5-proy-cli')) { H.formClienteProyecto(b.dataset.id); return; }
      if (b && b.classList.contains('js-f5-pano-filtro')) { H.rep_.filtroPano = b.dataset.f; Array.prototype.forEach.call(H.x_.raiz().querySelectorAll('.js-f5-pano-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === H.rep_.filtroPano)); }); var tp = H.x_.raiz().querySelector('.js-f5-pano'); if (tp) tp.innerHTML = H.cuerpoPanorama(); return; }
      if (b && b.classList.contains('js-f5-vacias')) { H.rep_.vacias = !H.rep_.vacias; H.pintarFlujo(); return; }
      if (b && b.classList.contains('js-f5-nmeses')) { H.rep_.meses = Number(b.dataset.n); H.verFlujo(H.x_); return; }
      var cel = t.closest('.fin4-hoja td.fin4-cel');
      if (cel && !t.closest('input')) {
        if (H.est_.editando) H.confirmar();
        H.seleccionar(+cel.dataset.r, +cel.dataset.c, true);
        if (ev.detail >= 2) H.editar();
      }
    });
    // Fuera de la celda en edición o del selector de meses: se cierran (lo escrito se guarda, como en Excel).
    document.addEventListener('mousedown', function (ev) {
      if (H.pop_ && !H.pop_.el.contains(ev.target) && !ev.target.closest('.js-f5-mes-mas')) H.cerrarMeses();
      if (H.popA_ && !H.popA_.el.contains(ev.target) && !ev.target.closest('.js-f5-col-ayuda')) H.cerrarAyudaCol();
      if (H.est_.editando && !ev.target.closest('.fin4-editor') && !ev.target.closest('.fin5-ac') && !ev.target.closest('.fin4-hoja td.fin4-cel')) H.confirmar();
    });
    window.addEventListener('resize', function () { if (H.ac_) H.abrirAc(false); H.cerrarMeses(); H.cerrarAyudaCol(); });
    document.addEventListener('scroll', function (ev) { if (H.ac_) H.abrirAc(false); if (H.popA_ && !H.popA_.el.contains(ev.target)) H.cerrarAyudaCol(); }, true);
    // Una deuda de la lista se abre con Enter (como con el clic).
    // E3: Esc cierra el panel «Banco y grupos» cuando el foco está dentro, y devuelve el foco a su botón.
    raiz.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || !H.PREF_.lado || !ev.target.closest || !ev.target.closest('.fin5-lado')) return;
      ev.preventDefault(); H.abrirLado(false); var bl = raiz.querySelector('.fin7-lado-btn'); if (bl) bl.focus();
    });
    raiz.addEventListener('keydown', function (ev) { var tr = ev.target.closest && ev.target.closest('.js-f5-deuda'); if (tr && ev.key === 'Enter') { ev.preventDefault(); H.verDeuda(tr.dataset.id); } });
    raiz.addEventListener('keydown', function (ev) { var tr = ev.target.closest && ev.target.closest('.js-f5-pano-ficha'); if (tr && ev.key === 'Enter') { ev.preventDefault(); H.x_.ir('clientes', { cliente_ficha: tr.dataset.id }); } });
    raiz.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.classList.contains('js-f5-buscar')) { H.est_.busca = t.value; H.filtrar(true); }
      else if (t.classList.contains('js-f5-buscar-cli')) { H.rep_.buscaCli = t.value; var tb = H.x_.raiz().querySelector('.js-f5-cli'); if (tb) tb.innerHTML = H.cuerpoSaldos(); }
      else if (t.classList.contains('js-f5-buscar-pano')) { H.rep_.buscaPano = t.value; var tp2 = H.x_.raiz().querySelector('.js-f5-pano'); if (tp2) tp2.innerHTML = H.cuerpoPanorama(); }
      else if (t.classList.contains('js-f5-buscar-deuda')) { H.rep_.buscaDeuda = t.value; var td2 = H.x_.raiz().querySelector('.js-f5-deudas'); if (td2) td2.innerHTML = H.cuerpoDeudas(); }
      else if (t.classList.contains('js-f5-buscar-fact')) { H.rep_.buscaFact = t.value; var tf = H.x_.raiz().querySelector('.js-f5-fact'); if (tf) tf.innerHTML = H.cuerpoCobros(); }
    });
    raiz.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.classList.contains('js-f4-cuenta')) { H.est_.cuenta = t.value; H.est_.borrador = {}; H.x_.contexto({ cuenta_ref: t.value }); H.ver(H.x_); }
      else if (t.classList.contains('js-f4-decision')) {
        H.x_.api('finanzasHojaGrupo', { cuenta_ref: H.est_.cuenta, periodo: H.est_.periodo, letra: t.dataset.letra, decision: t.value }).then(function (r) { if (!r || !r.ok) H.error(r, 'No se pudo guardar.'); H.recargar(null); });
      }
      else if (t.classList.contains('js-f4-hasta')) { H.rep_.hasta = t.value; H.x_.contexto({ mes: t.value }); H.verFlujo(H.x_); }
      else if (t.classList.contains('js-f4-empresa')) { H.rep_.empresa = t.value; H.verFlujo(H.x_); }
      else if (t.classList.contains('js-f4-flujo-cuenta')) { H.rep_.flujoCuenta = t.value; H.verFlujo(H.x_); }
      else if (t.classList.contains('js-f5-pano-empresa')) { H.rep_.empresaPano = t.value; var tp3 = H.x_.raiz().querySelector('.js-f5-pano'); if (tp3) tp3.innerHTML = H.cuerpoPanorama(); }
      else if (t.classList.contains('js-f4-periodo')) { H.rep_.periodo = t.value; H.x_.contexto({ mes: t.value }); H.verSaldos(H.x_); }
    });
    // Teclado de planilla: solo cuando la hoja está en pantalla y no hay un diálogo abierto.
    document.addEventListener('keydown', function (ev) {
      if (H.pop_ && ev.key === 'Escape') { H.cerrarMeses(); return; }
      if (H.popA_ && ev.key === 'Escape') { var bA = H.popA_.btn; H.cerrarAyudaCol(); bA.focus(); return; }
      if (!enHoja() || document.querySelector('.sx2-drawer, .sx2-dialogo')) return;
      if (H.est_.editando) {
        var abierta = H.ac_ && H.ac_.items.length;
        if (abierta && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); H.moverAc(ev.key === 'ArrowDown' ? 1 : -1); }
        else if (ev.key === 'Enter') { ev.preventDefault(); if (abierta && H.ac_.i >= 0) H.elegirAc(H.ac_.i, 'abajo'); else H.confirmar('abajo'); }
        else if (ev.key === 'Tab') { ev.preventDefault(); if (abierta && H.ac_.i >= 0 && !ev.shiftKey) H.elegirAc(H.ac_.i, 'derecha'); else H.confirmar(ev.shiftKey ? 'izquierda' : 'derecha'); }
        else if (ev.key === 'Escape') { ev.preventDefault(); if (abierta && H.ac_.i >= 0) { H.ac_.i = -1; H.cerrarAc(); } else { H.cancelar(); H.seleccionar(H.est_.sel.r, H.est_.sel.c); } }
        return;
      }
      var a = document.activeElement;
      if (a && a !== document.body && !H.x_.raiz().contains(a)) return;
      if (a && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(a.tagName)) return;
      var k = ev.key, s = H.est_.sel;
      if (k === 'ArrowDown') { ev.preventDefault(); H.seleccionar(s.r + 1, s.c); }
      else if (k === 'ArrowUp') { ev.preventDefault(); H.seleccionar(s.r - 1, s.c); }
      else if (k === 'ArrowRight' || (k === 'Tab' && !ev.shiftKey)) { ev.preventDefault(); H.seleccionar(s.r, s.c + 1); }
      else if (k === 'ArrowLeft' || (k === 'Tab' && ev.shiftKey)) { ev.preventDefault(); H.seleccionar(s.r, s.c - 1); }
      else if ((k === 'd' || k === 'D') && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); H.copiarArriba(); }
      else if (k === 'Enter' && H.lineas()[s.r] && H.lineas()[s.r].nueva && H.listo()) { ev.preventDefault(); H.guardarNueva(); }
      else if (k === 'Enter' || k === 'F2') { ev.preventDefault(); H.editar(); }
      else if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); H.borrarCelda(); }
      else if (k.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); H.editar(k); }
    });
    document.addEventListener('paste', function (ev) {
      if (!enHoja() || H.est_.editando || !H.editable() || document.querySelector('.sx2-drawer, .sx2-dialogo')) return;
      var a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      var t = (ev.clipboardData || window.clipboardData).getData('text');
      if (/\t/.test(t)) { ev.preventDefault(); H.pegar(t); }
    });
  }
  function mesComun(x) { var m = x && x.contexto && x.contexto().mes; return /^\d{4}-\d{2}$/.test(String(m || '')) ? m : ''; }
  // v6: cada pestaña de «Clientes y cobranza» abre su parte de la cobranza.
  function verCobVista(v) { return function (x) { H.rep_.cobVista = v; H.verCobros(x); }; }
  window.SigsoFinanzasHoja = { ver: H.ver, verFlujo: H.verFlujo, verSaldos: H.verSaldos, verCobros: H.verCobros, verFacturas: verCobVista('facturas'), verClientes: verCobVista('clientes'), verDeudas: verCobVista('deudas'), verSii: verCobVista('sii'),
    pasos: function (d) { return H.caminoPasos(d); }, elegirCobros: function (v) { H.rep_.cobVista = v === 'deudas' ? 'deudas' : 'facturas'; } };

  // Lo que usan las otras piezas.
  H.enlazar = enlazar;
  H.mesComun = mesComun;
})();
