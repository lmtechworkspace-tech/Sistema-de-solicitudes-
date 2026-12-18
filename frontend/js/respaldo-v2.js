/**
 * respaldo-v2.js — Respaldo documental (v17, 2026-12-18).
 *
 * El equipo (quien tiene el módulo `respaldo_documental`; el Administrador siempre)
 * pide documentos a un cliente DEL MAESTRO DE CLIENTES con un enlace sin clave, y
 * revisa lo que llega. El cliente nunca escribe su nombre ni su RUT: el enlace ya
 * dice de quién es (ver documentos.html y backend/logica/respaldoDocumental.js).
 *   Bandeja         indicadores, filtros y la lista de pedidos.
 *   Nuevo pedido    cliente (buscador), período, plantilla y documentos, mensaje y plazo.
 *                   Al crear: el enlace, con Copiar, WhatsApp y Correo.
 *   Pedido          avance por documento, visor de cada archivo, aprobar u observar,
 *                   mover a otro documento, y la vida del enlace (cerrar, reabrir,
 *                   extender, enlace nuevo, anular). Registro de lo que pasó.
 */
(function () {
  'use strict';

  var U = UIv2;
  var esc = U.esc;
  var datos_ = null, turno_ = 0, vista_ = 'bandeja', abierto_ = '', det_ = null, filtro_ = 'TODOS', busca_ = '', soloMios_ = false;
  var nuevo_ = null, visor_ = '';
  var TONO = { ENVIADO: 'neutro', ABIERTO: 'primario', EN_CURSO: 'primario', RECIBIDO: 'alerta', OBSERVADO: 'critico', CERRADO: 'ok', VENCIDO: 'neutro', ANULADO: 'neutro' };
  var TONO_ITEM = { PENDIENTE: 'neutro', SUBIDO: 'alerta', SIN_MOVIMIENTO: 'neutro', OBSERVADO: 'critico', APROBADO: 'ok' };
  var FILTROS = [['TODOS', 'Todos'], ['REVISAR', 'Por revisar'], ['ESPERANDO', 'Esperando al cliente'], ['VENCIDO', 'Vencidos'], ['CERRADO', 'Cerrados'], ['FUERA', 'Fuera de la base']];
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(texto, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: texto, tipo: tipo || 'exito' }); }
  function contenedor() {
    var s = document.getElementById('modulo-respaldo_documental');
    if (!s) return null;
    var c = document.getElementById('respaldo-v2');
    if (!c) { c = document.createElement('div'); c.id = 'respaldo-v2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function fechaCorta(iso) {
    if (!iso) return '';
    var d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return '';
    return d.getDate() + ' ' + MESES[d.getMonth()];
  }
  function haceCuanto(iso) {
    if (!iso) return '';
    var min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return 'recién';
    if (min < 60) return 'hace ' + min + ' min';
    var h = Math.round(min / 60);
    if (h < 24) return 'hace ' + h + ' h';
    var d = Math.round(h / 24);
    return d === 1 ? 'ayer' : d < 8 ? 'hace ' + d + ' días' : fechaCorta(iso);
  }
  function kb(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function esImagen(mime) { return /^image\/(jpeg|png|gif|webp)$/.test(mime); }
  function primerNombre(n) { return String(n || '').split(' ')[0]; }

  // --- carga ----------------------------------------------------------------------------------
  function cargar() {
    var c = contenedor();
    if (!c) return;
    if (!datos_) c.innerHTML = '<div class="sx2-pagina">' + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6) + '</div>';
    var t = ++turno_;
    api('respaldoDatos').then(function (r) {
      if (t !== turno_) return;
      if (!r.ok) { c.innerHTML = '<div class="sx2-pagina">' + U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: r.message }) + '</div>'; return; }
      datos_ = r.data;
      if (vista_ === 'pedido' && abierto_) abrirPedido(abierto_, true); else pintar();
    });
  }
  function refrescar() { cargar(); }

  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    if (vista_ === 'nuevo') return pintarNuevo();
    if (vista_ === 'pedido' && det_) return pintarPedido();
    vista_ = 'bandeja';
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera('Respaldo documental', 'Documentos que los clientes suben con un enlace, sin clave',
      U.boton({ texto: 'Nuevo pedido', icono: 'nueva', variante: 'primario', clase: 'js-rd-nuevo' })) + kpis() + bandeja() + '</div>';
    U.animar(c);
  }
  function cabecera(titulo, migas, acciones) {
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + esc(migas) + '</span><h1>' + esc(titulo) + '</h1></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }

  // --- bandeja --------------------------------------------------------------------------------
  function kpis() {
    var k = datos_.indicadores;
    return '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'bandeja', tono: k.por_revisar ? 'alerta' : 'ok', etiqueta: 'Con archivos por revisar', valor: k.por_revisar, filtro: 'REVISAR', activo: filtro_ === 'REVISAR' }) +
      U.kpi({ i: 1, icono: 'reloj', tono: 'primario', etiqueta: 'Esperando al cliente', valor: k.esperando, filtro: 'ESPERANDO', activo: filtro_ === 'ESPERANDO' }) +
      U.kpi({ i: 2, icono: 'alerta', tono: k.vencidos ? 'critico' : 'neutro', etiqueta: 'Enlaces vencidos', valor: k.vencidos, filtro: 'VENCIDO', activo: filtro_ === 'VENCIDO' }) +
      U.kpi({ i: 3, icono: 'check', tono: 'ok', etiqueta: 'Cerrados de ' + mesTxt(datos_.mes_sugerido).toLowerCase(), valor: k.cerrados_mes,
        unidad: k.total_mes ? 'de ' + k.total_mes : '', progreso: k.total_mes ? k.cerrados_mes / k.total_mes * 100 : null, filtro: 'CERRADO', activo: filtro_ === 'CERRADO' }) +
      '</div>';
  }
  function mesTxt(ym) { var p = String(ym || '').split('-'); return p.length === 2 ? MESES_L[Number(p[1]) - 1] + ' ' + p[0] : ym; }
  function pasaFiltro(p) {
    if (soloMios_ && !p.mio) return false;
    if (filtro_ === 'REVISAR' && !(p.por_revisar > 0 && p.estado !== 'CERRADO' && p.estado !== 'ANULADO')) return false;
    if (filtro_ === 'ESPERANDO' && ['ENVIADO', 'ABIERTO', 'EN_CURSO', 'OBSERVADO'].indexOf(p.estado) === -1) return false;
    if (filtro_ === 'VENCIDO' && p.estado !== 'VENCIDO') return false;
    if (filtro_ === 'CERRADO' && p.estado !== 'CERRADO') return false;
    if (filtro_ === 'FUERA' && !p.fuera_base) return false;
    if (filtro_ === 'TODOS' && p.estado === 'ANULADO') return false;
    if (busca_) {
      var q = busca_.toLowerCase();
      if ((p.cliente_nombre + ' ' + p.cliente_rut + ' ' + p.folio + ' ' + p.periodo_txt).toLowerCase().indexOf(q) === -1) return false;
    }
    return true;
  }
  function bandeja() {
    var lista = datos_.pedidos.filter(pasaFiltro);
    var barra = '<div class="rd2-barra">' + FILTROS.map(function (f) {
      return U.chip({ texto: f[1], activo: filtro_ === f[0], datos: { filtro: f[0] }, clase: 'js-rd-filtro' });
    }).join('') + U.chip({ texto: 'Solo los míos', icono: 'persona', activo: soloMios_, clase: 'js-rd-mios' }) +
      '<label class="sx2-buscar rd2-buscar">' + U.ico('lupa', 16) + '<input class="sx2-input js-rd-buscar" type="search" placeholder="Cliente, RUT o folio" value="' + esc(busca_) + '" aria-label="Buscar pedido"></label></div>';
    if (!datos_.pedidos.length) {
      return U.card({ cuerpo: U.vacio({ icono: 'carpeta', titulo: 'Aún no hay pedidos', texto: 'Crea el primero: eliges el cliente, marcas qué documentos necesitas y le mandas el enlace por WhatsApp o correo.',
        accion: U.boton({ texto: 'Nuevo pedido', icono: 'nueva', variante: 'primario', clase: 'js-rd-nuevo' }) }) });
    }
    var filas = lista.map(function (p) {
      var pct = p.total ? Math.round(p.listos / p.total * 100) : 0;
      return '<tr class="sx2-fila--clic js-rd-abrir" data-id="' + esc(p.pedido_id) + '" tabindex="0">' +
        '<td><div class="rd2-cli"><b>' + esc(p.cliente_nombre) + (p.fuera_base ? ' <span class="rd2-fuera">Fuera de la base</span>' : '') + '</b><span>' + esc(p.cliente_rut || 'sin RUT') + ' · ' + esc(p.folio) + '</span></div></td>' +
        '<td>' + esc(p.periodo_txt) + '</td>' +
        '<td><div class="rd2-avance">' + U.barra(pct, pct === 100 ? 'ok' : 'primario') + '<span>' + p.listos + '/' + p.total + '</span></div></td>' +
        '<td>' + U.badge(p.estado_txt, TONO[p.estado]) + (p.por_revisar ? ' <span class="rd2-nuevo">' + p.por_revisar + ' por revisar</span>' : '') + '</td>' +
        '<td class="rd2-tenue">' + esc(haceCuanto(p.ultima_actividad)) + '</td>' +
        '<td class="rd2-tenue">' + esc(primerNombre(p.creado_por_nombre)) + '</td></tr>';
    }).join('');
    return U.card({ sinRelleno: true, cuerpo: barra + (lista.length ?
      '<div class="sx2-tabla-wrap"><table class="sx2-tabla"><thead><tr><th>Cliente</th><th>Período</th><th>Avance</th><th>Estado</th><th>Última actividad</th><th>Pidió</th></tr></thead><tbody>' + filas + '</tbody></table></div>' :
      U.vacio({ icono: 'filtro', titulo: 'Nada con este filtro', texto: 'Prueba con «Todos» o borra la búsqueda.' })) });
  }

  // --- nuevo pedido ---------------------------------------------------------------------------
  function iniciarNuevo(clienteId) {
    var pl = datos_.plantillas[0];
    nuevo_ = { cliente_id: clienteId || '', buscaCli: '', fuera: null, periodoModo: 'mes', periodo: datos_.mes_sugerido, periodo_txt: '', plantilla: pl.id,
      sel: {}, mensaje: '', fecha_limite: '', vigencia: 30, enviando: false, error: '', creado: null };
    aplicarPlantilla(pl.id);
    vista_ = 'nuevo'; pintar();
  }
  function aplicarPlantilla(id) {
    var pl = datos_.plantillas.filter(function (p) { return p.id === id; })[0];
    nuevo_.plantilla = id; nuevo_.sel = {};
    if (pl) pl.tipos.forEach(function (t) { nuevo_.sel[t.tipo_id] = { obligatorio: t.obligatorio }; });
  }
  function clientePorId(id) { return datos_.clientes.filter(function (c) { return c.cliente_id === id; })[0]; }
  function pintarNuevo() {
    var c = contenedor(), n = nuevo_;
    if (n.creado) return pintarCreado();
    var cli = clientePorId(n.cliente_id);
    var bloqueCli;
    if (n.fuera) {
      var f = n.fuera;
      bloqueCli = '<div class="rd2-fuera-caja"><div class="rd2-fila"><span class="rd2-fuera">Cliente fuera de la base</span><span style="flex:1"></span>' +
        U.boton({ texto: 'Buscar en la base', icono: 'lupa', variante: 'fantasma', sm: true, clase: 'js-rd-fuera-no' }) + '</div>' +
        '<div class="rd2-fila">' +
        U.campo('Razón social o nombre', '<input class="sx2-input js-rd-fuera" data-k="nombre" maxlength="120" value="' + esc(f.nombre) + '" placeholder="Como lo conozcas; después se puede corregir">') +
        U.campo('RUT (opcional)', '<input class="sx2-input js-rd-fuera" data-k="rut" maxlength="12" value="' + esc(f.rut) + '" placeholder="76.123.456-7">') + '</div>' +
        '<div class="rd2-fila">' +
        U.campo('Correo (opcional)', '<input class="sx2-input js-rd-fuera" data-k="correo" type="email" maxlength="120" value="' + esc(f.correo) + '">') +
        U.campo('Celular (opcional)', '<input class="sx2-input js-rd-fuera" data-k="telefono" maxlength="30" value="' + esc(f.telefono) + '" placeholder="9 1234 5678">') + '</div>' +
        '<p class="rd2-nota">El pedido queda marcado «Fuera de la base». Después puedes corregir el nombre y los datos, y vincularlo con el cliente cuando ya esté creado en la base. No se crea nada en el maestro de clientes.</p></div>';
    } else if (cli) {
      bloqueCli = '<div class="rd2-cli-elegido"><span class="rd2-cli-ico">' + U.ico('empresa', 20) + '</span><div class="rd2-cli"><b>' + esc(cli.nombre) + '</b><span>' + esc(cli.rut) +
        (cli.correo ? ' · ' + esc(cli.correo) : '') + (cli.telefono ? ' · ' + esc(cli.telefono) : '') + '</span></div>' +
        U.boton({ texto: 'Cambiar', variante: 'fantasma', sm: true, clase: 'js-rd-cli-cambiar' }) + '</div>' +
        '<p class="rd2-nota">El cliente no escribe su nombre ni su RUT: el enlace ya sale con estos datos de la base de SIGSO.</p>';
    } else {
      var q = n.buscaCli.toLowerCase().replace(/[.\-\s]/g, '');
      var res = !q ? [] : datos_.clientes.filter(function (x) {
        return (x.nombre.toLowerCase() + ' ' + x.rut.replace(/[.\-\s]/g, '').toLowerCase()).indexOf(n.buscaCli.toLowerCase()) !== -1 || x.rut.replace(/[.\-\s]/g, '').toLowerCase().indexOf(q) !== -1;
      }).slice(0, 8);
      bloqueCli = '<label class="sx2-buscar">' + U.ico('lupa', 16) + '<input class="sx2-input js-rd-cli-buscar" type="search" autocomplete="off" placeholder="Busca por razón social o RUT (' + datos_.clientes.length + ' clientes vigentes)" value="' + esc(n.buscaCli) + '"></label>' +
        (q ? (res.length ? '<ul class="rd2-resultados">' + res.map(function (x) {
          return '<li><button type="button" class="js-rd-cli" data-id="' + esc(x.cliente_id) + '"><b>' + esc(x.nombre) + '</b><span>' + esc(x.rut) + '</span></button></li>';
        }).join('') + '</ul>' : '<p class="rd2-nota">No hay un cliente vigente con eso.</p>') : '') +
        '<div class="rd2-fila" style="margin-top:8px">' + U.boton({ texto: q && !res.length ? 'Agregar «' + n.buscaCli.trim().slice(0, 40) + '» como cliente fuera de la base' : 'Cliente que no está en la base',
          icono: 'nueva', variante: q && !res.length ? 'secundario' : 'fantasma', sm: true, clase: 'js-rd-fuera-si' }) + '</div>';
    }
    var tipos = datos_.tipos.filter(function (t) { return t.tipo_id !== 'RDT-otr'; });
    var docs = tipos.map(function (t) {
      var s = n.sel[t.tipo_id];
      return '<div class="rd2-doc' + (s ? ' es-sel' : '') + '"><label class="rd2-doc__check"><input type="checkbox" class="js-rd-doc" data-id="' + esc(t.tipo_id) + '"' + (s ? ' checked' : '') + '>' +
        '<span><b>' + esc(t.nombre) + '</b>' + (t.pregunta ? ' <em>pregunta «' + esc(t.pregunta) + '»</em>' : '') + '<small>' + esc(t.ayuda) + '</small></span></label>' +
        (s ? U.segmento([{ id: '1', texto: 'Obligatorio' }, { id: '0', texto: 'Opcional' }], s.obligatorio ? '1' : '0', 'js-rd-obl" data-tipo="' + esc(t.tipo_id)) : '') + '</div>';
    }).join('');
    var nSel = Object.keys(n.sel).length;
    var periodo = n.periodoModo === 'mes' ?
      '<input type="month" class="sx2-input js-rd-periodo" value="' + esc(n.periodo) + '" max="' + new Date().toISOString().slice(0, 7) + '">' :
      '<input type="text" class="sx2-input js-rd-periodo-txt" maxlength="60" placeholder="Ej.: Renta AT2027, Inicio de actividades" value="' + esc(n.periodo_txt) + '">';
    var cuerpo =
      seccion('1', 'Cliente', bloqueCli) +
      seccion('2', 'Período', '<div class="rd2-fila">' + U.segmento([{ id: 'mes', texto: 'Un mes' }, { id: 'txt', texto: 'Otro (texto)' }], n.periodoModo, 'js-rd-pmodo') + periodo + '</div>') +
      seccion('3', 'Qué documentos', '<div class="rd2-fila">' + datos_.plantillas.map(function (p) {
        return U.chip({ texto: p.nombre, activo: n.plantilla === p.id, datos: { id: p.id }, clase: 'js-rd-plantilla' });
      }).join('') + '</div><div class="rd2-docs">' + docs + '</div><p class="rd2-nota">«Otros documentos» se agrega siempre como opcional, para lo que el cliente quiera sumar.</p>') +
      seccion('4', 'Mensaje y plazo', U.campo('Mensaje para el cliente (opcional)', '<textarea class="sx2-input rd2-area js-rd-mensaje" maxlength="1000" rows="3" placeholder="Hola, necesitamos los documentos de ' + esc(n.periodoModo === 'mes' ? mesTxt(n.periodo).toLowerCase() : 'este período') + ' para preparar tu declaración. ¡Gracias!">' + esc(n.mensaje) + '</textarea>') +
        '<div class="rd2-fila">' + U.campo('Fecha límite (opcional)', '<input type="date" class="sx2-input js-rd-limite" value="' + esc(n.fecha_limite) + '" min="' + new Date().toISOString().slice(0, 10) + '">', 'Se le muestra al cliente.') +
        U.campo('El enlace dura', '<select class="sx2-select js-rd-vigencia">' + [7, 15, 30, 60, 90].map(function (d) { return '<option value="' + d + '"' + (n.vigencia === d ? ' selected' : '') + '>' + d + ' días</option>'; }).join('') + '</select>', 'Después se puede extender.') + '</div>');
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera('Nuevo pedido de documentos', 'Respaldo documental',
      U.boton({ texto: 'Volver', icono: 'izquierda', variante: 'fantasma', clase: 'js-rd-volver' })) +
      '<div class="rd2-nuevo">' + cuerpo +
      (n.error ? '<p class="rd2-error" role="alert">' + esc(n.error) + '</p>' : '') +
      '<div class="rd2-pie">' + '<span class="rd2-tenue">' + nSel + (nSel === 1 ? ' documento' : ' documentos') + ' + «Otros»</span><span style="flex:1"></span>' +
      U.boton({ texto: 'Cancelar', clase: 'js-rd-volver' }) +
      U.boton({ texto: n.enviando ? 'Creando…' : 'Crear pedido y enlace', icono: 'enlace', variante: 'primario', clase: 'js-rd-crear', deshabilitado: n.enviando || !(cli || (n.fuera && n.fuera.nombre.trim().length >= 2)) || !nSel }) + '</div></div></div>';
    U.animar(c);
  }
  function seccion(n, titulo, html) {
    return '<section class="sx2-card rd2-seccion"><h2 class="rd2-seccion__t"><span>' + n + '</span>' + esc(titulo) + '</h2>' + html + '</section>';
  }
  function crear(forzar) {
    var n = nuevo_;
    n.error = ''; n.enviando = true; pintarNuevo();
    var items = datos_.tipos.filter(function (t) { return n.sel[t.tipo_id]; }).map(function (t) { return { tipo_id: t.tipo_id, obligatorio: n.sel[t.tipo_id].obligatorio }; });
    api('respaldoCrearPedido', {
      cliente_id: n.fuera ? '' : n.cliente_id, cliente_nuevo: n.fuera || null, periodo: n.periodoModo === 'mes' ? n.periodo : '', periodo_txt: n.periodoModo === 'txt' ? n.periodo_txt : '',
      items: items, mensaje: n.mensaje, fecha_limite: n.fecha_limite, vigencia_dias: n.vigencia, forzar: !!forzar
    }).then(function (r) {
      n.enviando = false;
      if (!r.ok) { n.error = r.message || 'No se pudo crear.'; pintarNuevo(); return; }
      n.creado = r.data;
      datos_ = null; api('respaldoDatos').then(function (x) { if (x.ok) datos_ = x.data; });
      pintarNuevo();
    });
  }
  function textoWhatsApp(p, enlace) {
    return 'Hola ' + p.cliente_nombre + ', te escribe ' + primerNombre(p.creado_por_nombre) + ' de HomePymes. Para ' + p.periodo_txt.toLowerCase() +
      ' necesitamos que subas tus documentos en este enlace (no necesitas clave, puedes sacar fotos desde el celular):\n' + enlace +
      (p.fecha_limite ? '\nIdealmente antes del ' + fechaCorta(p.fecha_limite) + '.' : '') + '\n¡Gracias!';
  }
  function telefonoWa(t) {
    var d = String(t || '').replace(/\D/g, '');
    if (d.length === 9 && d[0] === '9') d = '56' + d;
    return d.length >= 11 ? d : '';
  }
  function bloqueEnlace(p, enlace) {
    var tel = telefonoWa(p.cliente_telefono);
    return '<div class="rd2-enlace"><input class="sx2-input js-rd-enlace" readonly value="' + esc(enlace) + '" aria-label="Enlace del cliente">' +
      U.boton({ texto: 'Copiar', icono: 'copiar', clase: 'js-rd-copiar' }) + '</div>' +
      '<div class="rd2-fila">' +
      '<a class="sx2-boton sx2-boton--primario rd2-wa" target="_blank" rel="noopener" href="https://wa.me/' + tel + '?text=' + encodeURIComponent(textoWhatsApp(p, enlace)) + '">' + U.ico('comentario', 16) + 'Enviar por WhatsApp</a>' +
      U.boton({ texto: p.cliente_correo ? 'Enviar por correo a ' + p.cliente_correo : 'Enviar por correo', icono: 'correo', clase: 'js-rd-correo', datos: { id: p.pedido_id } }) + '</div>' +
      '<p class="rd2-nota">' + (tel ? 'WhatsApp se abre con el número del cliente y el mensaje listo.' : 'El cliente no tiene celular en la base: WhatsApp se abre para que elijas el chat.') + '</p>';
  }
  function pintarCreado() {
    var c = contenedor(), r = nuevo_.creado, p = r.pedido;
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera('Pedido creado · ' + p.folio, 'Respaldo documental',
      U.boton({ texto: 'Ir a la bandeja', icono: 'izquierda', variante: 'fantasma', clase: 'js-rd-volver' })) +
      U.card({ titulo: p.cliente_nombre + ' · ' + p.periodo_txt, icono: 'check', cuerpo:
        '<p class="rd2-nota">Mándale este enlace al cliente. Lo abre en el celular o en el computador, sin clave, y sube fotos o archivos. Te avisamos en SIGSO cuando envíe.</p>' +
        bloqueEnlace(p, r.enlace) +
        '<div class="rd2-fila" style="margin-top:12px">' + U.boton({ texto: 'Ver el pedido', icono: 'ojo', clase: 'js-rd-abrir', datos: { id: p.pedido_id } }) +
        U.boton({ texto: 'Otro pedido', icono: 'nueva', variante: 'fantasma', clase: 'js-rd-nuevo' }) + '</div>' }) + '</div>';
    U.animar(c);
  }

  // --- pedido ---------------------------------------------------------------------------------
  function abrirPedido(id, silencioso) {
    abierto_ = id; vista_ = 'pedido';
    var c = contenedor();
    if (!silencioso || !det_) c.innerHTML = '<div class="sx2-pagina">' + U.esqueleto('tarjetas', 3) + '</div>';
    api('respaldoPedido', { pedido_id: id }).then(function (r) {
      if (vista_ !== 'pedido' || abierto_ !== id) return;
      if (!r.ok) { aviso(r.message || 'No se pudo abrir.', 'error'); vista_ = 'bandeja'; det_ = null; pintar(); return; }
      det_ = r.data; pintarPedido();
    });
  }
  function tras(r, msj) {
    if (!r.ok) { aviso(r.message || 'No se pudo guardar.', 'error'); return false; }
    det_ = r.data; if (msj) aviso(msj); pintarPedido();
    api('respaldoDatos').then(function (x) { if (x.ok) datos_ = x.data; });
    return true;
  }
  function pintarPedido() {
    var c = contenedor(), p = det_;
    var pct = p.total ? Math.round(p.listos / p.total * 100) : 0;
    var acciones = U.boton({ texto: 'Bandeja', icono: 'izquierda', variante: 'fantasma', clase: 'js-rd-volver' });
    var resumen = '<div class="rd2-resumen">' +
      '<div><span class="rd2-et">Estado</span>' + U.badge(p.estado_txt, TONO[p.estado]) + '</div>' +
      '<div><span class="rd2-et">Avance</span><div class="rd2-avance">' + U.barra(pct, pct === 100 ? 'ok' : 'primario') + '<span>' + p.listos + ' de ' + p.total + '</span></div></div>' +
      '<div><span class="rd2-et">Pidió</span>' + esc(p.creado_por_nombre) + ' · ' + esc(fechaCorta(p.fecha_creacion)) + '</div>' +
      '<div><span class="rd2-et">El cliente</span>' + (p.primera_apertura ? 'abrió el ' + esc(fechaCorta(p.primera_apertura)) : 'aún no abre el enlace') +
        (p.enviado_en ? ' · envió ' + esc(haceCuanto(p.enviado_en)) : '') + '</div>' +
      (p.fecha_limite ? '<div><span class="rd2-et">Fecha límite</span>' + esc(fechaCorta(p.fecha_limite)) + '</div>' : '') +
      '<div><span class="rd2-et">Enlace vence</span>' + (p.estado === 'ANULADO' ? '—' : esc(fechaCorta(p.vence_en))) + '</div></div>' +
      (p.remitente_nombre || p.comentario ? '<div class="rd2-comentario"><b>' + esc(p.remitente_nombre || 'El cliente') + (p.remitente_contacto ? ' · ' + esc(p.remitente_contacto) : '') + '</b>' +
        (p.comentario ? '<p>' + esc(p.comentario) + '</p>' : '') + '</div>' : '') +
      (p.faltan_obligatorios.length && p.estado !== 'CERRADO' && p.estado !== 'ANULADO' ? '<p class="rd2-falta">' + U.ico('alerta', 14) + ' Falta: ' + esc(p.faltan_obligatorios.join(', ')) + '</p>' : '');
    var gestion = clienteHtml(p) + gestionHtml(p);
    var items = p.items.map(itemHtml).join('');
    var registro = p.registro.length ? '<ol class="rd2-registro">' + p.registro.slice(0, 30).map(function (x) {
      return '<li><span class="rd2-tenue">' + esc(haceCuanto(x.timestamp)) + '</span> <b>' + esc(x.actor) + '</b> ' + esc(x.detalle || x.accion) + (x.dispositivo ? ' <span class="rd2-tenue">(' + esc(x.dispositivo) + ')</span>' : '') + '</li>';
    }).join('') + '</ol>' : '<p class="rd2-nota">Sin movimientos.</p>';
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera(p.cliente_nombre + ' · ' + p.periodo_txt, p.folio + ' · ' + p.cliente_rut, acciones) +
      '<div class="sx2-grid"><div class="sx2-col-8 sx2-col--apila rd2-items">' + U.card({ cuerpo: resumen }) + items + '</div>' +
      '<div class="sx2-col-4 sx2-col--apila">' + gestion + U.card({ titulo: 'Registro', icono: 'actividad', cuerpo: registro }) + '</div></div></div>';
    U.animar(c);
  }
  function clienteHtml(p) {
    var filas = [['Razón social', p.cliente_nombre], ['RUT', p.cliente_rut || 'sin RUT'], ['Correo', p.cliente_correo || '—'], ['Celular', p.cliente_telefono || '—']];
    var cuerpo = (p.fuera_base ? '<p class="rd2-aviso-fuera"><span class="rd2-fuera">Fuera de la base</span> Revisa que el nombre esté bien y, cuando el cliente esté creado en la base, vincúlalo.</p>' : '') +
      '<dl class="rd2-datos">' + filas.map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') + '</dl>' +
      '<div class="rd2-gestion">' + U.boton({ texto: p.fuera_base ? 'Editar datos' : 'Editar contacto', icono: 'editar', sm: true, clase: 'js-rd-cli-editar' }) +
      (p.fuera_base ? U.boton({ texto: 'Vincular con la base', icono: 'enlace', variante: 'primario', sm: true, clase: 'js-rd-cli-vincular' }) : '') + '</div>' +
      (p.fuera_base ? '' : '<p class="rd2-nota">El nombre y el RUT vienen de la base de clientes; aquí solo se cambia el contacto de este pedido.</p>');
    return U.card({ titulo: 'Cliente', icono: 'empresa', cuerpo: cuerpo });
  }
  function editarClienteForm() {
    var p = det_, fb = p.fuera_base;
    U.formulario({
      titulo: fb ? 'Datos del cliente' : 'Contacto del cliente en este pedido', boton: 'Guardar',
      campos: (fb ? U.campo('Razón social o nombre', '<input class="sx2-input" name="nombre" maxlength="120" value="' + esc(p.cliente_nombre) + '">', 'El cliente lo ve en su enlace.') +
          U.campo('RUT (opcional)', '<input class="sx2-input" name="rut" maxlength="12" value="' + esc(p.cliente_rut) + '">') : '') +
        U.campo('Correo', '<input class="sx2-input" type="email" name="correo" maxlength="120" value="' + esc(p.cliente_correo) + '">') +
        U.campo('Celular', '<input class="sx2-input" name="telefono" maxlength="30" value="' + esc(p.cliente_telefono) + '">', 'Para abrir WhatsApp directo con el cliente.'),
      enviar: function (d) { d.pedido_id = p.pedido_id; return api('respaldoEditarCliente', d); },
      aviso: 'Datos del cliente guardados.',
      listo: function (r) { tras(r); }
    });
  }
  function normaNombre(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(spa|ltda|limitada|eirl|sa|s a)\b/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function vincularForm() {
    var p = det_, base = normaNombre(p.cliente_nombre), palabras = base.split(' ').filter(function (w) { return w.length > 2; });
    var rutP = String(p.cliente_rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
    var puntaje = function (c) {
      if (rutP && String(c.rut).replace(/[^0-9kK]/g, '').toUpperCase() === rutP) return 100;
      var n = normaNombre(c.nombre); return n === base ? 90 : palabras.filter(function (w) { return n.indexOf(w) !== -1; }).length;
    };
    var lista = datos_.clientes.map(function (c) { return { c: c, s: puntaje(c) }; }).sort(function (a, b) { return b.s - a.s || a.c.nombre.localeCompare(b.c.nombre, 'es'); });
    var parecidos = lista.filter(function (x) { return x.s > 0; }).slice(0, 5);
    U.formulario({
      titulo: 'Vincular con un cliente de la base', boton: 'Vincular',
      campos: U.campo('Cliente de la base', '<select class="sx2-select" name="cliente_id"><option value="">Elige el cliente…</option>' +
          (parecidos.length ? '<optgroup label="Parecidos">' + parecidos.map(function (x) { return '<option value="' + esc(x.c.cliente_id) + '">' + esc(x.c.nombre) + ' · ' + esc(x.c.rut) + '</option>'; }).join('') + '</optgroup>' : '') +
          '<optgroup label="Todos">' + lista.map(function (x) { return '<option value="' + esc(x.c.cliente_id) + '">' + esc(x.c.nombre) + ' · ' + esc(x.c.rut) + '</option>'; }).join('') + '</optgroup></select>',
          'El pedido toma el nombre y el RUT de la base. Los archivos ya subidos se mantienen. Si el cliente aún no está en la base, primero hay que crearlo en Clientes.'),
      preparar: function (d) { return d.cliente_id ? d : 'Elige un cliente de la lista.'; },
      enviar: function (d) { return api('respaldoEditarCliente', { pedido_id: p.pedido_id, cliente_id: d.cliente_id }); },
      aviso: 'Pedido vinculado con el cliente de la base.',
      listo: function (r) { tras(r); }
    });
  }
  function gestionHtml(p) {
    var vivo = p.estado !== 'ANULADO';
    var cuerpo = '';
    if (vivo && p.abierto) cuerpo += bloqueEnlace(p, p.enlace);
    else if (p.estado === 'VENCIDO') cuerpo += '<p class="rd2-nota">El enlace venció: el cliente ya no puede subir. Extiéndelo para reabrirlo.</p>';
    else if (p.estado === 'CERRADO') cuerpo += '<p class="rd2-nota">Pedido cerrado: el cliente ve su comprobante pero ya no sube.</p>';
    else if (!vivo) cuerpo += '<p class="rd2-nota">Pedido anulado: el enlace ya no sirve.</p>';
    if (vivo) {
      cuerpo += '<div class="rd2-gestion">' +
        (p.estado !== 'CERRADO' ? U.boton({ texto: 'Cerrar pedido', icono: 'check', variante: 'primario', sm: true, clase: 'js-rd-gest', datos: { a: 'CERRAR' } }) :
          U.boton({ texto: 'Reabrir', icono: 'candado', sm: true, clase: 'js-rd-gest', datos: { a: 'REABRIR' } })) +
        U.boton({ texto: 'Extender plazo', icono: 'calendario', sm: true, clase: 'js-rd-gest', datos: { a: 'EXTENDER' } }) +
        U.boton({ texto: 'Enlace nuevo', icono: 'enlace', sm: true, clase: 'js-rd-gest', datos: { a: 'NUEVO_ENLACE' } }) +
        U.boton({ texto: 'Anular', icono: 'basura', variante: 'fantasma', sm: true, clase: 'js-rd-gest', datos: { a: 'ANULAR' } }) + '</div>';
    }
    return U.card({ titulo: 'Enlace del cliente', icono: 'enlace', cuerpo: cuerpo });
  }
  function itemHtml(i) {
    var cab = '<div class="rd2-item__cab"><div><h3>' + esc(i.nombre) + (i.obligatorio ? '' : ' <span class="rd2-tenue">(opcional)</span>') + '</h3>' +
      (i.pregunta ? '<span class="rd2-resp">' + esc(i.pregunta) + ' <b>' + (i.respuesta === 'SI' ? 'Sí' : i.respuesta === 'NO' ? 'No' : 'sin responder') + '</b></span>' : '') + '</div>' +
      U.badge(i.estado_txt, TONO_ITEM[i.estado]) + '</div>';
    var nota = i.nota_cliente ? '<p class="rd2-nota-cli">' + U.ico('comentario', 14) + ' «' + esc(i.nota_cliente) + '»</p>' : '';
    var obs = i.observacion ? '<p class="rd2-obs">Le pediste: ' + esc(i.observacion) + '</p>' : '';
    var arch = i.archivos.length ? '<ul class="rd2-archivos">' + i.archivos.map(function (a) {
      var est = a.revision === 'APROBADO' ? U.badge('Aprobado', 'ok') : a.revision === 'OBSERVADO' ? U.badge('Observado', 'critico') : U.badge('Nuevo', 'alerta');
      return '<li class="rd2-archivo' + (visor_ === a.archivo_id ? ' es-abierto' : '') + '">' +
        '<button type="button" class="rd2-archivo__abrir js-rd-ver" data-id="' + esc(a.archivo_id) + '">' +
        (esImagen(a.mime) ? '<img src="' + esc(a.url) + '" alt="" loading="lazy">' : '<span class="rd2-archivo__ico">' + U.ico('documento', 20) + '</span>') +
        '<span class="rd2-archivo__txt"><b>' + esc(a.nombre_ordenado) + '</b><span>' + esc(a.nombre_original) + ' · ' + kb(a.bytes) + ' · ' + esc(haceCuanto(a.subido_en)) + (a.dispositivo ? ' · ' + esc(a.dispositivo) : '') + '</span>' +
        (a.observacion ? '<span class="rd2-obs-txt">' + esc(a.observacion) + '</span>' : '') + '</span></button>' + est + '</li>' +
        (visor_ === a.archivo_id ? visorHtml(a, i) : '');
    }).join('') + '</ul>' : (i.sin_movimiento ? '<p class="rd2-nota">El cliente marcó que este período no tuvo.</p>' : '<p class="rd2-nota">Aún no sube nada.</p>');
    var acc = det_.estado === 'ANULADO' ? '' : '<div class="rd2-fila">' +
      (i.archivos.length && i.estado !== 'APROBADO' ? U.boton({ texto: 'Aprobar todo', icono: 'check', sm: true, clase: 'js-rd-item', datos: { id: i.item_id, a: 'APROBAR' } }) : '') +
      U.boton({ texto: i.observacion ? 'Cambiar lo que pides' : 'Pedir corrección', icono: 'comentario', sm: true, variante: 'fantasma', clase: 'js-rd-item', datos: { id: i.item_id, a: 'OBSERVAR' } }) +
      (i.observacion ? U.boton({ texto: 'Quitar observación', sm: true, variante: 'fantasma', clase: 'js-rd-item', datos: { id: i.item_id, a: 'LIMPIAR' } }) : '') + '</div>';
    return '<section class="sx2-card rd2-item">' + cab + obs + nota + arch + acc + '</section>';
  }
  function visorHtml(a, item) {
    var ver = esImagen(a.mime) ? '<img src="' + esc(a.url) + '" alt="' + esc(a.nombre_original) + '">' :
      a.mime === 'application/pdf' ? '<iframe src="' + esc(a.url) + '" title="' + esc(a.nombre_original) + '"></iframe>' :
        '<div class="rd2-visor__sin">' + U.ico('documento', 28) + '<p>Este tipo no se ve en el navegador. Descárgalo para abrirlo.</p></div>';
    var otros = det_.items.filter(function (x) { return x.item_id !== item.item_id; });
    return '<li class="rd2-visor">' + ver + '<div class="rd2-fila">' +
      U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-rd-rev', datos: { id: a.archivo_id, r: 'APROBADO' } }) +
      U.boton({ texto: 'Observar', icono: 'comentario', sm: true, clase: 'js-rd-rev', datos: { id: a.archivo_id, r: 'OBSERVADO' } }) +
      (a.revision ? U.boton({ texto: 'Dejar sin revisar', sm: true, variante: 'fantasma', clase: 'js-rd-rev', datos: { id: a.archivo_id, r: '' } }) : '') +
      '<a class="sx2-boton sx2-boton--secundario sx2-boton--sm" href="' + esc(a.url) + '&d=1" rel="noopener">' + U.ico('descargar', 14) + 'Descargar</a>' +
      '<a class="sx2-boton sx2-boton--fantasma sx2-boton--sm" href="' + esc(a.url) + '" target="_blank" rel="noopener">' + U.ico('expandir', 14) + 'Abrir aparte</a>' +
      (otros.length ? '<select class="sx2-select rd2-mover js-rd-mover" data-id="' + esc(a.archivo_id) + '" aria-label="Mover a otro documento"><option value="">Mover a…</option>' +
        otros.map(function (x) { return '<option value="' + esc(x.item_id) + '">' + esc(x.nombre) + '</option>'; }).join('') + '</select>' : '') +
      '</div></li>';
  }
  function pedirTexto(titulo, etiqueta, valor, boton, ayuda) {
    return new Promise(function (ok) {
      var listo = false;
      U.formulario({
        titulo: titulo, boton: boton || 'Guardar',
        campos: U.campo(etiqueta, '<textarea class="sx2-input rd2-area" name="t" rows="3" maxlength="500">' + esc(valor || '') + '</textarea>', ayuda),
        preparar: function (d) { return d.t ? d : 'Escribe el motivo.'; },
        enviar: function (d) { listo = true; ok(d.t); return Promise.resolve({ ok: true }); },
        alMontar: function (form, dr) { var cerrar = dr.cerrar; dr.cerrar = function (x) { cerrar(x); if (!listo) ok(null); }; }
      });
    });
  }
  function gestionar(a) {
    var p = det_;
    if (a === 'CERRAR') {
      var faltan = p.faltan_obligatorios.length;
      U.confirmar({ titulo: 'Cerrar el pedido', texto: (faltan ? 'Aún falta: ' + p.faltan_obligatorios.join(', ') + '. ' : '') + 'El cliente verá su comprobante y ya no podrá subir. Puedes reabrirlo después.', boton: 'Cerrar pedido' })
        .then(function (si) { if (si) api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'CERRAR' }).then(function (r) { tras(r, 'Pedido cerrado.'); }); });
    } else if (a === 'REABRIR') {
      api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'REABRIR' }).then(function (r) { tras(r, 'Reabierto: el cliente puede volver a subir.'); });
    } else if (a === 'EXTENDER') {
      U.formulario({ titulo: 'Extender el plazo del enlace', boton: 'Extender',
        campos: U.campo('Días más desde hoy', '<select class="sx2-select" name="dias">' + [7, 15, 30, 60].map(function (d) { return '<option value="' + d + '"' + (d === 15 ? ' selected' : '') + '>' + d + ' días</option>'; }).join('') + '</select>', 'Si estaba vencido, vuelve a abrirse.'),
        enviar: function (d) { return api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'EXTENDER', dias: Number(d.dias) }).then(function (r) { if (r.ok) tras(r, 'Plazo extendido.'); return r; }); } });
    } else if (a === 'NUEVO_ENLACE') {
      U.confirmar({ titulo: 'Crear un enlace nuevo', texto: 'El enlace anterior deja de funcionar al tiro. Úsalo si se lo mandaste a la persona equivocada o se compartió de más. Lo ya subido se mantiene.', boton: 'Crear enlace nuevo', peligro: true })
        .then(function (si) { if (si) api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'NUEVO_ENLACE' }).then(function (r) { tras(r, 'Enlace nuevo listo: mándaselo al cliente.'); }); });
    } else if (a === 'ANULAR') {
      pedirTexto('Anular el pedido', 'Motivo', '', 'Anular', 'El enlace deja de servir y el pedido sale de la bandeja. Lo subido queda guardado.').then(function (m) {
        if (m) api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'ANULAR', motivo: m }).then(function (r) { tras(r, 'Pedido anulado.'); });
      });
    }
  }

  // --- eventos --------------------------------------------------------------------------------
  function copiar(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto).then(function () { aviso('Enlace copiado.'); }, function () { aviso('Cópialo a mano desde el cuadro.', 'error'); });
    aviso('Cópialo a mano desde el cuadro.', 'error');
  }
  function alClic(ev) {
    var t = ev.target.closest('button, a, tr.js-rd-abrir');
    if (!t || !contenedor().contains(t)) return;
    var cl = t.classList;
    if (cl.contains('js-rd-nuevo')) iniciarNuevo();
    else if (cl.contains('js-rd-volver')) { vista_ = 'bandeja'; det_ = null; abierto_ = ''; visor_ = ''; if (!datos_) cargar(); else pintar(); }
    else if (cl.contains('js-rd-abrir')) { visor_ = ''; abrirPedido(t.dataset.id); }
    else if (cl.contains('sx2-kpi--clic')) { filtro_ = filtro_ === t.dataset.filtro ? 'TODOS' : t.dataset.filtro; pintar(); }
    else if (cl.contains('js-rd-filtro')) { filtro_ = t.dataset.filtro; pintar(); }
    else if (cl.contains('js-rd-mios')) { soloMios_ = !soloMios_; pintar(); }
    else if (cl.contains('js-rd-cli')) { nuevo_.cliente_id = t.dataset.id; nuevo_.buscaCli = ''; pintarNuevo(); }
    else if (cl.contains('js-rd-fuera-si')) {
      var txt = nuevo_.buscaCli.trim(), esRut = /^[\d.\-\skK]+$/.test(txt) && /\d{6}/.test(txt.replace(/\D/g, ''));
      nuevo_.fuera = { nombre: esRut ? '' : txt, rut: esRut ? txt : '', correo: '', telefono: '' }; nuevo_.cliente_id = ''; pintarNuevo();
      var fn = contenedor().querySelector('.js-rd-fuera[data-k="' + (esRut || !txt ? 'nombre' : 'rut') + '"]'); if (fn) fn.focus();
    }
    else if (cl.contains('js-rd-fuera-no')) { nuevo_.fuera = null; pintarNuevo(); var bb = contenedor().querySelector('.js-rd-cli-buscar'); if (bb) bb.focus(); }
    else if (cl.contains('js-rd-cli-editar')) editarClienteForm();
    else if (cl.contains('js-rd-cli-vincular')) vincularForm();
    else if (cl.contains('js-rd-cli-cambiar')) { nuevo_.cliente_id = ''; pintarNuevo(); var b = contenedor().querySelector('.js-rd-cli-buscar'); if (b) b.focus(); }
    else if (cl.contains('js-rd-plantilla')) { aplicarPlantilla(t.dataset.id); pintarNuevo(); }
    else if (cl.contains('js-rd-pmodo')) { nuevo_.periodoModo = t.dataset.id; pintarNuevo(); }
    else if (cl.contains('js-rd-obl')) { var s = nuevo_.sel[t.dataset.tipo]; if (s) { s.obligatorio = t.dataset.id === '1'; pintarNuevo(); } }
    else if (cl.contains('js-rd-crear')) crear(false);
    else if (cl.contains('js-rd-copiar')) copiar(contenedor().querySelector('.js-rd-enlace').value);
    else if (cl.contains('js-rd-correo')) {
      var pid = t.dataset.id, p = det_ && det_.pedido_id === pid ? det_ : nuevo_ && nuevo_.creado ? nuevo_.creado.pedido : null;
      U.formulario({ titulo: 'Enviar el enlace por correo', boton: 'Enviar',
        campos: U.campo('Correo del cliente', '<input class="sx2-input" type="email" name="correo" value="' + esc(p && p.cliente_correo || '') + '" required>', 'Sale con el logo de HomePymes; si responde, te llega a ti.'),
        enviar: function (d) { return api('respaldoEnviarCorreo', { pedido_id: pid, correo: d.correo }); },
        aviso: function (r) { return 'Correo enviado a ' + r.data.correo + '.'; },
        listo: function () { if (det_ && det_.pedido_id === pid) abrirPedido(pid, true); } });
    }
    else if (cl.contains('js-rd-ver')) { visor_ = visor_ === t.dataset.id ? '' : t.dataset.id; pintarPedido(); }
    else if (cl.contains('js-rd-rev')) {
      var id = t.dataset.id, rev = t.dataset.r;
      var hacer = function (obs) { api('respaldoRevisarArchivo', { archivo_id: id, revision: rev, observacion: obs || '' }).then(function (r) { tras(r, rev === 'OBSERVADO' ? 'Observado: el cliente lo verá en su enlace.' : ''); }); };
      if (rev === 'OBSERVADO') pedirTexto('Observar el archivo', 'Qué tiene que corregir el cliente', '', 'Observar', 'Ej.: la foto salió borrosa; falta la segunda página.').then(function (m) { if (m) hacer(m); });
      else hacer('');
    }
    else if (cl.contains('js-rd-item')) {
      var iid = t.dataset.id, a = t.dataset.a;
      var item = det_.items.filter(function (x) { return x.item_id === iid; })[0];
      if (a === 'OBSERVAR') pedirTexto('Pedir corrección · ' + item.nombre, 'Qué necesitas del cliente', item.observacion, 'Guardar', 'El cliente lo ve destacado en su enlace. Si ya envió, el pedido vuelve a «Observado».').then(function (m) {
        if (m) api('respaldoRevisarItem', { item_id: iid, accion: 'OBSERVAR', observacion: m }).then(function (r) { tras(r, 'Listo: el cliente verá lo que pides.'); });
      });
      else api('respaldoRevisarItem', { item_id: iid, accion: a }).then(function (r) { tras(r, a === 'APROBAR' ? 'Documento aprobado.' : ''); });
    }
    else if (cl.contains('js-rd-gest')) gestionar(t.dataset.a);
  }
  function alCambio(ev) {
    var t = ev.target, cl = t.classList;
    if (cl.contains('js-rd-doc')) {
      if (t.checked) nuevo_.sel[t.dataset.id] = { obligatorio: true };
      else delete nuevo_.sel[t.dataset.id];
      nuevo_.plantilla = ''; pintarNuevo();
    } else if (cl.contains('js-rd-periodo')) nuevo_.periodo = t.value;
    else if (cl.contains('js-rd-limite')) nuevo_.fecha_limite = t.value;
    else if (cl.contains('js-rd-vigencia')) nuevo_.vigencia = Number(t.value);
    else if (cl.contains('js-rd-mover') && t.value) {
      api('respaldoMoverArchivo', { archivo_id: t.dataset.id, item_id: t.value }).then(function (r) { tras(r, 'Archivo movido y renombrado.'); });
    }
  }
  var tBusca = null;
  function alEscribir(ev) {
    var t = ev.target, cl = t.classList;
    if (cl.contains('js-rd-buscar')) {
      busca_ = t.value; clearTimeout(tBusca);
      tBusca = setTimeout(function () { var pos = t.selectionStart; pintar(); var b = contenedor().querySelector('.js-rd-buscar'); if (b) { b.focus(); b.setSelectionRange(pos, pos); } }, 180);
    } else if (cl.contains('js-rd-cli-buscar')) {
      nuevo_.buscaCli = t.value; var pos2 = t.selectionStart; pintarNuevo();
      var b2 = contenedor().querySelector('.js-rd-cli-buscar'); if (b2) { b2.focus(); b2.setSelectionRange(pos2, pos2); }
    } else if (cl.contains('js-rd-fuera')) {
      var antes = nuevo_.fuera.nombre.trim().length >= 2;
      nuevo_.fuera[t.dataset.k] = t.value;
      var b3 = contenedor().querySelector('.js-rd-crear');
      if (b3 && antes !== (nuevo_.fuera.nombre.trim().length >= 2)) b3.disabled = !(nuevo_.fuera.nombre.trim().length >= 2 && Object.keys(nuevo_.sel).length);
    } else if (cl.contains('js-rd-periodo-txt')) nuevo_.periodo_txt = t.value;
    else if (cl.contains('js-rd-mensaje')) nuevo_.mensaje = t.value;
  }
  function alTecla(ev) {
    if (ev.key !== 'Enter') return;
    var tr = ev.target.closest && ev.target.closest('tr.js-rd-abrir');
    if (tr) { visor_ = ''; abrirPedido(tr.dataset.id); }
  }
  var enganchado = false;
  function enganchar() {
    var c = contenedor();
    if (!c || enganchado) return;
    enganchado = true;
    c.addEventListener('click', alClic);
    c.addEventListener('change', alCambio);
    c.addEventListener('input', alEscribir);
    c.addEventListener('keydown', alTecla);
  }

  window.SigsoRespaldo = {
    cargar: function () { enganchar(); cargar(); },
    refrescar: function () { enganchar(); if (vista_ === 'nuevo') return; cargar(); }
  };
})();
