/**
 * finanzas-informes-v2.js — «Descargar» de Finanzas: exportar CSV/XLSX con sus
 * metadatos y el respaldo completo cifrado (backend/logica/finanzasExportar.js).
 *
 * E5 (09-12-2026): el «Informe en PDF» largo (tablero) se retiró en E4; de este
 * archivo queda solo lo que usa «Descargar», que se abre desde el Informe del mes.
 */
(function () {
  'use strict';

  var U = UIv2;
  var x_ = null;
  // La base y la comparación que viajan como metadatos del archivo exportado.
  var est_ = { base: 'CASH_GROSS', comparacion: 'PREVIOUS_PERIOD' };

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function descargar(b64, nombre, mime) {
    var bin = atob(b64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([u], { type: mime }));
    var a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }


  var TIPOS = [['movimientos', 'Movimientos del banco', 'Cada pieza confirmada o pendiente, con su clasificación.'], ['operaciones', 'Operaciones registradas', 'El registro diario, con estado y conciliación.'],
    ['aplicaciones', 'Aplicaciones a facturas', 'Qué cobro se aplicó a qué factura.'], ['cartera', 'Cartera por factura', 'Saldo de cada factura hoy (confirmado y sugerido).'],
    ['fondos', 'Fondos por gestión', 'Recibido, pagado y saldo por cliente y gestión.'], ['presupuesto', 'Presupuesto y real', 'Por concepto y mes, en la base del presupuesto.'], ['informe', 'Informe del mes', 'Las cifras del contrato del informe.']];
  function verExportar(x) {
    x_ = x; enlazar();
    var c = x.contexto();
    x.catalogo().then(function (cat) {
      x.pagina(x.cab('exportar') + '<div class="fin2-exp sx2-entra">' + U.card({ titulo: 'Qué exportar', icono: 'exportar', cuerpo:
        '<div class="fin2-exp__tipos" role="radiogroup" aria-label="Qué exportar">' + TIPOS.map(function (t, i) {
          return '<label class="fin2-exp__tipo"><input type="radio" name="fin-exp-tipo" value="' + t[0] + '"' + (i === 0 ? ' checked' : '') + '><span><b>' + txt(t[1]) + '</b><small>' + txt(t[2]) + '</small></span></label>';
        }).join('') + '</div>' +
        '<div class="fin2-form-grid">' + U.campo('Mes', '<input type="month" class="sx2-input js-fine-mes" value="' + txt(c.periodo || '') + '">', 'Se exporta el mes elegido. La cartera es de hoy; el presupuesto, del año.') +
          '<label class="sx2-campo fin2-check"><input type="checkbox" class="js-fine-todo"><span>Todo el historial (movimientos, operaciones o aplicaciones de todos los meses)</span></label>' +
          U.campo('Año (presupuesto)', '<input type="number" class="sx2-input js-fine-anio" min="2020" max="2100" value="' + txt((c.periodo || '').slice(0, 4) || new Date().getFullYear()) + '">') +
          U.campo('Empresa', '<select class="sx2-input js-fine-emp"><option value="">Todas</option>' + ((cat && cat.empresas) || []).map(function (e) { return '<option' + (e === c.empresa ? ' selected' : '') + '>' + txt(e) + '</option>'; }).join('') + '</select>') +
          U.campo('Formato', '<select class="sx2-input js-fine-fmt"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (;)</option></select>', 'El CSV neutraliza textos que Excel tomaría como fórmula.') + '</div>' +
        '<p class="fin2-ayuda">Cada archivo lleva sus metadatos: filtros, corte, base, estado de los datos, revisión y quién lo generó. Queda en la bitácora.</p>' +
        '<div class="fin2-acciones">' + U.boton({ texto: 'Descargar', icono: 'descargar', variante: 'primario', clase: 'js-fine-ir', datos: { cap: 'EXPORTAR' } }) + '</div>' }) +
        // v5.9 · Respaldo completo, cifrado: se abre fuera de SIGSO (doble clic) solo con la clave.
        U.card({ titulo: 'Respaldo completo (cifrado)', icono: 'candado', cuerpo:
          '<p class="fin2-ayuda">Un solo archivo con la planilla de todas las cuentas y meses, las facturas, las deudas anteriores y los préstamos. Se abre con doble clic en cualquier navegador, <b>sin SIGSO</b>, y pide la clave. Sin la clave nadie lo puede leer: guárdala en un lugar seguro, porque no se puede recuperar.</p>' +
          '<div class="fin2-form-grid">' + U.campo('Clave de respaldo', '<input type="password" class="sx2-input js-fine-k1" autocomplete="new-password" minlength="10">', 'Al menos 10 caracteres.') +
            U.campo('Repite la clave', '<input type="password" class="sx2-input js-fine-k2" autocomplete="new-password" minlength="10">') + '</div>' +
          '<p class="fin2-ayuda">Además, si el servidor tiene configurada la clave y el correo de respaldo, SIGSO envía este mismo archivo cada lunes a las 08:00 y guarda las últimas 12 copias.</p>' +
          '<div class="fin2-acciones">' + U.boton({ texto: 'Descargar respaldo', icono: 'descargar', variante: 'primario', clase: 'js-fine-resp', datos: { cap: 'EXPORTAR' } }) + '</div>' }) + '</div>');
    });
  }
  function exportar(b) {
    var raiz = x_.raiz();
    var tipo = (raiz.querySelector('input[name="fin-exp-tipo"]:checked') || {}).value;
    var todo = raiz.querySelector('.js-fine-todo').checked;
    var f = { periodo: todo ? '' : raiz.querySelector('.js-fine-mes').value, empresa: raiz.querySelector('.js-fine-emp').value, anio: raiz.querySelector('.js-fine-anio').value, todo: todo,
      base: est_.base, comparacion: est_.comparacion };
    b.disabled = true;
    x_.api('finanzasExportar', { tipo: tipo, formato: raiz.querySelector('.js-fine-fmt').value, filtros: f }).then(function (r) {
      b.disabled = false;
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo exportar.', 'error'); return; }
      descargar(r.data.base64, r.data.nombre, r.data.mime);
      x_.aviso(r.data.filas + ' fila(s) exportadas.', 'exito');
    });
  }

  function respaldo(b) {
    var raiz = x_.raiz(), k1 = raiz.querySelector('.js-fine-k1'), k2 = raiz.querySelector('.js-fine-k2');
    if (!k1.value || k1.value.length < 10) { x_.aviso('La clave debe tener al menos 10 caracteres.', 'error'); k1.focus(); return; }
    if (k1.value !== k2.value) { x_.aviso('Las dos claves no son iguales.', 'error'); k2.focus(); return; }
    b.disabled = true;
    x_.api('finanzasDescargarRespaldo', { clave: k1.value }).then(function (r) {
      b.disabled = false;
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo armar el respaldo.', 'error'); return; }
      k1.value = ''; k2.value = '';
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.data.html], { type: 'text/html' })); a.download = r.data.nombre;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      x_.aviso('Respaldo descargado. Se abre con doble clic y tu clave.', 'exito');
    });
  }

  // =====================================================================================
  var enlazado_ = false;
  function enlazar() {
    var raiz = x_.raiz();
    if (enlazado_ || !raiz) return;
    enlazado_ = true;
    raiz.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b || !raiz.contains(b)) return;
      if (b.classList.contains('js-fine-ir')) exportar(b);
      else if (b.classList.contains('js-fine-resp')) respaldo(b);
    });
  }

  window.SigsoFinanzasInformes = { verExportar: verExportar };
})();
