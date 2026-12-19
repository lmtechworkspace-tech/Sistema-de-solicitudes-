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
 *   v18:
 *   Clientes        el EXPEDIENTE de cada cliente: todo lo que ha mandado, por período
 *                   o por carpeta (Compras y gastos, Socios, Laboral…), con buscador y
 *                   descarga en ZIP ordenado (todo, un año o un pedido).
 *   Catálogo        documentos que se pueden pedir y plantillas: crear, editar, ordenar,
 *                   activar/desactivar y eliminar. No cambia los pedidos ya creados.
 *   Para recordar   pedidos con el plazo encima y obligatorios pendientes, con el
 *                   WhatsApp listo para recordarle al cliente.
 */
(function () {
  'use strict';

  var U = UIv2;
  var esc = U.esc;
  var datos_ = null, turno_ = 0, vista_ = 'bandeja', abierto_ = '', det_ = null, filtro_ = 'TODOS', busca_ = '', soloMios_ = false;
  var nuevo_ = null, visor_ = '';
  var seccion_ = 'pedidos', cat_ = null, exp_ = null, expClave_ = '', expModo_ = 'periodo', expAnio_ = '', expBusca_ = '', cliBusca_ = '';
  var TONO = { ENVIADO: 'neutro', ABIERTO: 'primario', EN_CURSO: 'primario', RECIBIDO: 'alerta', OBSERVADO: 'critico', CERRADO: 'ok', VENCIDO: 'neutro', ANULADO: 'neutro' };
  var TONO_ITEM = { PENDIENTE: 'neutro', SUBIDO: 'alerta', RESPONDIDO: 'primario', SIN_MOVIMIENTO: 'neutro', OBSERVADO: 'critico', APROBADO: 'ok' };
  var RESP_TXT = { '': 'Sin pregunta', SINO: 'Sí o No', MONTO: 'Monto en pesos', TEXTO: 'Texto corto' };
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
  function pesos(n) { var d = String(n == null ? '' : n).replace(/\D/g, ''); return d ? '$' + Number(d).toLocaleString('es-CL') : ''; }
  function respuestaTxt(i) {
    if (!i.respuesta) return 'sin responder';
    if (i.respuesta_tipo === 'MONTO') return pesos(i.respuesta);
    if (i.respuesta_tipo === 'TEXTO') return '«' + i.respuesta + '»';
    return i.respuesta === 'SI' ? 'Sí' : i.respuesta === 'NO' ? 'No' : i.respuesta;
  }
  function mb(b) { return b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : kb(b); }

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
      if (vista_ === 'pedido' && abierto_) abrirPedido(abierto_, true);
      else if (vista_ === 'expediente' && expClave_) abrirExpediente(expClave_, true);
      else pintar();
    });
  }
  function refrescar() { cargar(); }

  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    if (vista_ === 'nuevo') return pintarNuevo();
    if (vista_ === 'pedido' && det_) return pintarPedido();
    if (vista_ === 'expediente' && exp_) return pintarExpediente();
    vista_ = 'bandeja';
    var nCli = (datos_.clientes_exp || []).length;
    var pestanas = '<div class="rd2-pestanas" role="tablist">' + [['pedidos', 'Pedidos', 'bandeja', datos_.pedidos.filter(function (p) { return p.estado !== 'ANULADO'; }).length],
      ['clientes', 'Documentación de clientes', 'carpeta', nCli], ['catalogo', 'Catálogo', 'ajustes', null]].map(function (t) {
      return '<button type="button" role="tab" class="rd2-pestana js-rd-sec' + (seccion_ === t[0] ? ' es-activa' : '') + '" aria-selected="' + (seccion_ === t[0]) + '" data-sec="' + t[0] + '">' +
        U.ico(t[2], 16) + esc(t[1]) + (t[3] != null ? '<span class="rd2-pestana__n">' + t[3] + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    var cuerpo = seccion_ === 'clientes' ? clientesHtml() : seccion_ === 'catalogo' ? catalogoHtml() : recordarHtml() + kpis() + bandeja();
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera('Respaldo documental', 'Documentos que los clientes suben con un enlace, sin clave',
      U.boton({ texto: 'Nuevo pedido', icono: 'nueva', variante: 'primario', clase: 'js-rd-nuevo' })) + pestanas + cuerpo + '</div>';
    U.animar(c);
    if (seccion_ === 'catalogo' && !cat_) cargarCatalogo();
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
    nuevo_ = { cliente_id: clienteId || '', buscaCli: '', fuera: null, periodoModo: 'mes', periodo: datos_.mes_sugerido, periodo_txt: '', plantilla: pl ? pl.id : '',
      sel: {}, mensaje: '', fecha_limite: '', vigencia: 30, enviando: false, error: '', creado: null,
      departamento: datos_.departamento_sugerido || (datos_.departamentos || [])[0] || '' };
    if (pl) aplicarPlantilla(pl.id);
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
    var docs = porGrupo(tipos).map(function (g) {
      return '<div class="rd2-docs__grupo"><h3 class="rd2-docs__g">' + U.ico('carpeta', 14) + esc(g.grupo) + '</h3><div class="rd2-docs">' + g.lista.map(function (t) {
        var s = n.sel[t.tipo_id];
        return '<div class="rd2-doc' + (s ? ' es-sel' : '') + '"><label class="rd2-doc__check"><input type="checkbox" class="js-rd-doc" data-id="' + esc(t.tipo_id) + '"' + (s ? ' checked' : '') + '>' +
          '<span><b>' + esc(t.nombre) + '</b>' + (t.pregunta ? ' <em>' + (t.respuesta_tipo === 'MONTO' ? 'pide monto' : 'pregunta') + ': «' + esc(t.pregunta) + '»</em>' : '') + '<small>' + esc(t.ayuda) + '</small></span></label>' +
          (s ? U.segmento([{ id: '1', texto: 'Obligatorio' }, { id: '0', texto: 'Opcional' }], s.obligatorio ? '1' : '0', 'js-rd-obl" data-tipo="' + esc(t.tipo_id)) : '') + '</div>';
      }).join('') + '</div></div>';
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
      }).join('') + '</div>' + docs + '<p class="rd2-nota">«Otros documentos» se agrega siempre como opcional, para lo que el cliente quiera sumar. ¿Falta un documento? ' +
        '<button type="button" class="rd2-enlace-btn js-rd-ir-catalogo">Edítalo en el Catálogo</button>.</p>') +
      seccion('4', 'Quién pide, mensaje y plazo', U.campo('Lo pide', '<select class="sx2-select js-rd-depto">' + (datos_.departamentos || []).map(function (d) { return '<option' + (d === n.departamento ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>',
        'El cliente ve el departamento, no tu nombre. La lista se edita en el Catálogo.') + U.campo('Mensaje para el cliente (opcional)', '<textarea class="sx2-input rd2-area js-rd-mensaje" maxlength="1000" rows="3" placeholder="Hola, necesitamos los documentos de ' + esc(n.periodoModo === 'mes' ? mesTxt(n.periodo).toLowerCase() : 'este período') + ' para preparar tu declaración. ¡Gracias!">' + esc(n.mensaje) + '</textarea>') +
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
      items: items, mensaje: n.mensaje, fecha_limite: n.fecha_limite, vigencia_dias: n.vigencia, departamento: n.departamento, forzar: !!forzar
    }).then(function (r) {
      n.enviando = false;
      if (!r.ok) { n.error = r.message || 'No se pudo crear.'; pintarNuevo(); return; }
      n.creado = r.data;
      datos_ = null; api('respaldoDatos').then(function (x) { if (x.ok) datos_ = x.data; });
      pintarNuevo();
    });
  }
  function textoWhatsApp(p, enlace) {
    return 'Hola ' + p.cliente_nombre + ', te escribimos ' + desde(p.departamento) + '. Para ' + p.periodo_txt.toLowerCase() +
      ' necesitamos que subas tus documentos en este enlace (no necesitas clave, puedes sacar fotos desde el celular):\n' + enlace +
      (p.fecha_limite ? '\nIdealmente antes del ' + fechaCorta(p.fecha_limite) + '.' : '') + '\n¡Gracias!';
  }
  /** v19: el cliente lee el departamento («desde el Departamento de Contabilidad de HomePymes»), no una persona. */
  function desde(d) {
    d = String(d || '').trim();
    if (!d || d === 'HomePymes') return 'desde HomePymes';
    return 'desde ' + (/^(departamento|equipo|área|area)\b/i.test(d) ? 'el ' : '') + d + ' de HomePymes';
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
    var acciones = U.boton({ texto: 'Bandeja', icono: 'izquierda', variante: 'fantasma', clase: 'js-rd-volver' }) +
      U.boton({ texto: 'Expediente del cliente', icono: 'carpeta', clase: 'js-rd-exp', datos: { clave: p.cliente_clave } }) +
      (p.archivos ? U.boton({ texto: 'Descargar ZIP', icono: 'descargar', clase: 'js-rd-zip', datos: { pedido: p.pedido_id } }) : '');
    var resumen = '<div class="rd2-resumen">' +
      '<div><span class="rd2-et">Estado</span>' + U.badge(p.estado_txt, TONO[p.estado]) + '</div>' +
      '<div><span class="rd2-et">Avance</span><div class="rd2-avance">' + U.barra(pct, pct === 100 ? 'ok' : 'primario') + '<span>' + p.listos + ' de ' + p.total + '</span></div></div>' +
      '<div><span class="rd2-et">Lo pide (ve el cliente)</span>' + esc(p.departamento) + (p.estado !== 'ANULADO' ? ' <button type="button" class="rd2-enlace-btn js-rd-depto-cambiar">Cambiar</button>' : '') + '</div>' +
      '<div><span class="rd2-et">Lo creó</span>' + esc(p.creado_por_nombre) + ' · ' + esc(fechaCorta(p.fecha_creacion)) + '</div>' +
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
      (i.pregunta ? '<span class="rd2-resp">' + esc(i.pregunta) + ' <b>' + esc(respuestaTxt(i)) + '</b></span>' : '') + '</div>' +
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

  // --- v18: carpetas ------------------------------------------------------------------------
  function ordenGrupos() { return (datos_ && datos_.grupos) || (cat_ && cat_.grupos) || []; }
  /** [{ grupo, lista }] en el orden de las carpetas; las carpetas propias van al final. */
  function porGrupo(lista, campo) {
    var orden = ordenGrupos(), m = {}, claves = [];
    lista.forEach(function (x) { var g = x[campo || 'grupo'] || 'Otros'; if (!m[g]) { m[g] = []; claves.push(g); } m[g].push(x); });
    claves.sort(function (a, b) { var ia = orden.indexOf(a), ib = orden.indexOf(b); return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b, 'es'); });
    return claves.map(function (g) { return { grupo: g, lista: m[g] }; });
  }

  // --- v18: para recordar hoy -------------------------------------------------------------------
  function textoRecordatorio(p) {
    return 'Hola ' + p.cliente_nombre + ', te escribimos ' + desde(p.departamento) + '. Te recordamos que nos falta' +
      (p.faltan_obligatorios.length > 1 ? 'n' : '') + ' ' + p.faltan_obligatorios.join(', ').toLowerCase() + ' de ' + p.periodo_txt.toLowerCase() +
      (p.fecha_limite ? ' (el plazo ' + (p.fecha_limite < new Date().toISOString().slice(0, 10) ? 'era' : 'es') + ' el ' + fechaCorta(p.fecha_limite) + ')' : '') +
      '. Puedes subirlos en el mismo enlace, sin clave:\n' + p.enlace + '\n¡Gracias!';
  }
  function recordarHtml() {
    var lista = datos_.pedidos.filter(function (p) { return p.recordar; });
    if (!lista.length) return '';
    return '<section class="sx2-card rd2-recordar sx2-entra"><div class="rd2-recordar__cab">' + U.ico('campana', 18) + '<h2>Para recordar hoy</h2><span class="rd2-pestana__n">' + lista.length + '</span>' +
      '<span class="rd2-tenue">Plazo encima o vencido, y les falta algo obligatorio</span></div><ul class="rd2-recordar__lista">' + lista.map(function (p) {
        var tel = telefonoWa(p.cliente_telefono);
        return '<li><div class="rd2-cli"><b>' + esc(p.cliente_nombre) + ' · ' + esc(p.periodo_txt) + '</b><span>Falta: ' + esc(p.faltan_obligatorios.join(', ')) +
          (p.fecha_limite ? ' · plazo ' + esc(fechaCorta(p.fecha_limite)) : '') + '</span></div>' +
          '<a class="sx2-boton sx2-boton--primario sx2-boton--sm rd2-wa js-rd-recordar" target="_blank" rel="noopener" data-id="' + esc(p.pedido_id) + '" href="https://wa.me/' + tel + '?text=' + encodeURIComponent(textoRecordatorio(p)) + '">' + U.ico('comentario', 14) + 'Recordar por WhatsApp</a>' +
          U.boton({ texto: 'Ver', variante: 'fantasma', sm: true, clase: 'js-rd-abrir', datos: { id: p.pedido_id } }) + '</li>';
      }).join('') + '</ul></section>';
  }

  // --- v18: documentación de clientes (expedientes) -----------------------------------------
  function clientesHtml() {
    var todos = datos_.clientes_exp || [];
    if (!todos.length) return U.card({ cuerpo: U.vacio({ icono: 'carpeta', titulo: 'Aún no hay documentación', texto: 'Cuando un cliente suba documentos, su expediente aparece aquí, ordenado por año, período y carpeta.' }) });
    var q = cliBusca_.toLowerCase().replace(/[.\-\s]/g, '');
    var lista = todos.filter(function (c) { return !q || (c.nombre + c.rut).toLowerCase().replace(/[.\-\s]/g, '').indexOf(q) !== -1; });
    var tot = todos.reduce(function (s, c) { return { a: s.a + c.archivos, b: s.b + c.bytes, r: s.r + c.por_revisar }; }, { a: 0, b: 0, r: 0 });
    var kp = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'empresa', tono: 'primario', etiqueta: 'Clientes con documentación', valor: todos.length }) +
      U.kpi({ i: 1, icono: 'documento', tono: 'neutro', etiqueta: 'Archivos guardados', valor: tot.a, unidad: mb(tot.b) }) +
      U.kpi({ i: 2, icono: 'bandeja', tono: tot.r ? 'alerta' : 'ok', etiqueta: 'Archivos por revisar', valor: tot.r }) + '</div>';
    var barra = '<div class="rd2-barra"><label class="sx2-buscar rd2-buscar">' + U.ico('lupa', 16) + '<input class="sx2-input js-rd-cli-filtro" type="search" placeholder="Buscar cliente o RUT" value="' + esc(cliBusca_) + '" aria-label="Buscar cliente"></label></div>';
    var tarjetas = lista.length ? '<div class="rd2-clientes">' + lista.map(function (c) {
      return '<button type="button" class="rd2-cliente js-rd-exp" data-clave="' + esc(c.clave) + '">' +
        '<span class="rd2-cliente__ico">' + U.ico('carpeta', 22) + '</span>' +
        '<span class="rd2-cliente__txt"><b>' + esc(c.nombre) + (c.fuera_base ? ' <span class="rd2-fuera">Fuera de la base</span>' : '') + '</b>' +
        '<span>' + esc(c.rut || 'sin RUT') + ' · último: ' + esc(c.ultimo_periodo_txt || '—') + '</span>' +
        '<span class="rd2-cliente__datos"><i>' + c.pedidos + (c.pedidos === 1 ? ' período' : ' períodos') + '</i><i>' + c.archivos + (c.archivos === 1 ? ' archivo' : ' archivos') + ' · ' + esc(mb(c.bytes)) + '</i>' +
        (c.abiertos ? '<i class="es-abierto">' + c.abiertos + ' abierto' + (c.abiertos > 1 ? 's' : '') + '</i>' : '') +
        (c.por_revisar ? '<i class="es-revisar">' + c.por_revisar + ' por revisar</i>' : '') + '</span></span>' + U.ico('derecha', 16) + '</button>';
    }).join('') + '</div>' : U.vacio({ icono: 'filtro', titulo: 'Ningún cliente con eso', texto: 'Prueba con otra parte del nombre o el RUT.' });
    return kp + U.card({ sinRelleno: true, cuerpo: barra + '<div class="rd2-clientes-wrap">' + tarjetas + '</div>' });
  }
  function abrirExpediente(clave, silencioso) {
    expClave_ = clave; vista_ = 'expediente';
    if (!silencioso || !exp_ || exp_.cliente.clave !== clave) { exp_ = null; expAnio_ = ''; expBusca_ = ''; contenedor().innerHTML = '<div class="sx2-pagina">' + U.esqueleto('kpis', 3) + U.esqueleto('tarjetas', 3) + '</div>'; }
    api('respaldoExpediente', { clave: clave }).then(function (r) {
      if (vista_ !== 'expediente' || expClave_ !== clave) return;
      if (!r.ok) { aviso(r.message || 'No se pudo abrir.', 'error'); vista_ = 'bandeja'; pintar(); return; }
      exp_ = r.data; pintarExpediente();
    });
  }
  function coincide(texto) { return !expBusca_ || String(texto).toLowerCase().indexOf(expBusca_.toLowerCase()) !== -1; }
  function archivoChip(a) {
    var est = a.revision === 'APROBADO' ? 'ok' : a.revision === 'OBSERVADO' ? 'critico' : 'alerta';
    return '<a class="rd2-chip-arch rd2-chip-arch--' + est + '" href="' + esc(a.url) + '" target="_blank" rel="noopener" title="' + esc(a.nombre_original + ' · ' + kb(a.bytes)) + '">' +
      (esImagen(a.mime) ? '<img src="' + esc(a.url) + '" alt="" loading="lazy">' : '<span class="rd2-chip-arch__ico">' + U.ico('documento', 16) + '</span>') +
      '<span>' + esc(a.nombre_ordenado || a.nombre_original) + '</span></a>';
  }
  function itemExpHtml(i, conPeriodo) {
    var arch = i.archivos.filter(function (a) { return coincide(i.nombre + ' ' + a.nombre_ordenado + ' ' + a.nombre_original); });
    if (expBusca_ && !arch.length && !coincide(i.nombre)) return '';
    var extra = i.sin_movimiento ? '<span class="rd2-tenue">No tuvo en el período</span>' : i.pregunta && i.respuesta ? '<span class="rd2-resp">' + esc(i.pregunta) + ' <b>' + esc(respuestaTxt(i)) + '</b></span>' :
      !i.archivos.length ? '<span class="rd2-tenue">Sin archivos</span>' : '';
    return '<div class="rd2-exp-item"><div class="rd2-exp-item__cab"><b>' + esc(conPeriodo || i.nombre) + '</b>' + U.badge(i.estado_txt, TONO_ITEM[i.estado]) + extra + '</div>' +
      (arch.length ? '<div class="rd2-chips-arch">' + arch.map(archivoChip).join('') + '</div>' : '') + '</div>';
  }
  function pintarExpediente() {
    var c = contenedor(), e = exp_, cli = e.cliente;
    var periodos = e.periodos.filter(function (p) { return !expAnio_ || p.anio === expAnio_; });
    var acciones = U.boton({ texto: 'Clientes', icono: 'izquierda', variante: 'fantasma', clase: 'js-rd-volver-cli' }) +
      (cli.cliente_id ? U.boton({ texto: 'Pedir documentos', icono: 'nueva', clase: 'js-rd-nuevo-cli', datos: { id: cli.cliente_id } }) : '') +
      (e.totales.archivos ? U.boton({ texto: expAnio_ ? 'Descargar ' + expAnio_ + ' (ZIP)' : 'Descargar todo (ZIP)', icono: 'descargar', variante: 'primario', clase: 'js-rd-zip', datos: { clave: cli.clave, anio: expAnio_ } }) : '');
    var resumen = '<div class="rd2-exp-resumen"><div class="rd2-exp-ficha"><span class="rd2-cli-ico">' + U.ico('empresa', 22) + '</span><div class="rd2-cli"><b>' + esc(cli.nombre) +
      (cli.fuera_base ? ' <span class="rd2-fuera">Fuera de la base</span>' : '') + '</b><span>' + esc(cli.rut || 'sin RUT') + (cli.correo ? ' · ' + esc(cli.correo) : '') + (cli.telefono ? ' · ' + esc(cli.telefono) : '') + '</span></div></div>' +
      '<div class="rd2-exp-num"><div><b>' + e.totales.pedidos + '</b><span>períodos</span></div><div><b>' + e.totales.archivos + '</b><span>archivos</span></div><div><b>' + esc(mb(e.totales.bytes)) + '</b><span>guardado</span></div>' +
      '<div' + (e.totales.por_revisar ? ' class="es-alerta"' : '') + '><b>' + e.totales.por_revisar + '</b><span>por revisar</span></div></div></div>';
    var filtros = '<div class="rd2-barra rd2-barra--exp">' +
      U.chip({ texto: 'Todos los años', activo: !expAnio_, datos: { anio: '' }, clase: 'js-rd-exp-anio' }) +
      e.totales.anios.map(function (a) { return U.chip({ texto: a, activo: expAnio_ === a, datos: { anio: a }, clase: 'js-rd-exp-anio' }); }).join('') +
      '<span style="flex:1"></span>' + U.segmento([{ id: 'periodo', texto: 'Por período' }, { id: 'carpeta', texto: 'Por carpeta' }], expModo_, 'js-rd-exp-modo') +
      '<label class="sx2-buscar rd2-buscar">' + U.ico('lupa', 16) + '<input class="sx2-input js-rd-exp-buscar" type="search" placeholder="Buscar documento o archivo" value="' + esc(expBusca_) + '" aria-label="Buscar en el expediente"></label></div>';
    var sinRes = U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Sin resultados', texto: 'No hay documentos ni archivos con «' + expBusca_ + '».' }) });
    var cuerpo;
    if (!periodos.length) cuerpo = U.card({ cuerpo: U.vacio({ icono: 'filtro', titulo: 'Nada en ' + expAnio_, texto: 'Elige otro año.' }) });
    else if (expModo_ === 'carpeta') {
      // Carpeta → documento → períodos (lo más nuevo primero).
      var filas = [];
      periodos.forEach(function (p) { p.items.forEach(function (i) { filas.push({ grupo: i.grupo, i: i, p: p }); }); });
      cuerpo = porGrupo(filas).map(function (g) {
        var porDoc = {}, docs = [];
        g.lista.forEach(function (x) { if (!porDoc[x.i.nombre]) { porDoc[x.i.nombre] = []; docs.push(x.i.nombre); } porDoc[x.i.nombre].push(x); });
        var html = docs.map(function (d) {
          var filasDoc = porDoc[d].map(function (x) { return itemExpHtml(x.i, x.p.periodo_txt); }).join('');
          if (!filasDoc) return '';
          var nArch = porDoc[d].reduce(function (s, x) { return s + x.i.archivos.length; }, 0);
          return '<div class="rd2-exp-doc"><h4>' + U.ico('documento', 14) + esc(d) + ' <span class="rd2-tenue">' + nArch + (nArch === 1 ? ' archivo' : ' archivos') + '</span></h4>' + filasDoc + '</div>';
        }).join('');
        return html ? '<section class="sx2-card rd2-exp-grupo"><h3 class="rd2-exp-grupo__t">' + U.ico('carpeta', 18) + esc(g.grupo) + '</h3>' + html + '</section>' : '';
      }).join('') || sinRes;
    } else {
      var anioPrev = '';
      cuerpo = periodos.map(function (p) {
        var grupos = porGrupo(p.items).map(function (g) {
          var items = g.lista.map(function (i) { return itemExpHtml(i); }).join('');
          return items ? '<div class="rd2-exp-sub"><h4>' + U.ico('carpeta', 14) + esc(g.grupo) + '</h4>' + items + '</div>' : '';
        }).join('');
        if (!grupos) return '';
        var sep = p.anio !== anioPrev ? '<h2 class="rd2-exp-anio">' + esc(p.anio) + '</h2>' : '';
        anioPrev = p.anio;
        var pct = p.total ? Math.round(p.listos / p.total * 100) : 0;
        return sep + '<section class="sx2-card rd2-exp-periodo"><div class="rd2-exp-periodo__cab"><div><h3>' + esc(p.periodo_txt) + '</h3><span class="rd2-tenue">' + esc(p.folio) +
          (p.enviado_en ? ' · enviado ' + esc(fechaCorta(p.enviado_en)) + (p.remitente_nombre ? ' por ' + esc(p.remitente_nombre) : '') : '') + '</span></div>' +
          '<div class="rd2-avance">' + U.barra(pct, pct === 100 ? 'ok' : 'primario') + '<span>' + p.listos + '/' + p.total + '</span></div>' + U.badge(p.estado_txt, TONO[p.estado]) +
          '<div class="rd2-fila">' + U.boton({ texto: 'Abrir', icono: 'ojo', sm: true, variante: 'fantasma', clase: 'js-rd-abrir', datos: { id: p.pedido_id } }) +
          (p.items.some(function (i) { return i.archivos.length; }) ? U.boton({ texto: 'ZIP', icono: 'descargar', sm: true, variante: 'fantasma', clase: 'js-rd-zip', datos: { pedido: p.pedido_id } }) : '') + '</div></div>' +
          (p.comentario ? '<p class="rd2-nota-cli">' + U.ico('comentario', 14) + ' «' + esc(p.comentario) + '»</p>' : '') + grupos + '</section>';
      }).join('') || sinRes;
    }
    c.innerHTML = '<div class="sx2-pagina rd2">' + cabecera(cli.nombre, 'Documentación del cliente · ' + (cli.rut || 'sin RUT'), acciones) +
      U.card({ cuerpo: resumen }) + filtros + '<div class="rd2-exp">' + cuerpo + '</div></div>';
    U.animar(c);
  }

  // --- v18: descarga ZIP ------------------------------------------------------------------------
  function descargarZip(datosZip, boton) {
    var url = String(window.SIGSO_CONFIG.NODE_API_URL || '').replace(/\/v1\/accion\/?$/, '/v1/respaldo/zip');
    var tok = ''; try { tok = localStorage.getItem('sigso_portal_token') || ''; } catch (e) { /* */ }
    var antes = boton ? boton.innerHTML : '';
    if (boton) { boton.disabled = true; boton.textContent = 'Armando ZIP…'; }
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ portal_token: tok, data: datosZip }) })
      .then(function (r) {
        if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || 'No se pudo armar el ZIP.'); });
        var cd = r.headers.get('Content-Disposition') || '', m = /filename\*=UTF-8''([^;]+)/.exec(cd);
        return r.blob().then(function (b) { return { b: b, nombre: m ? decodeURIComponent(m[1]) : 'respaldo.zip' }; });
      })
      .then(function (x) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(x.b); a.download = x.nombre;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        aviso('ZIP listo: ' + x.nombre);
      })
      .catch(function (e) { aviso(e.message || 'No se pudo armar el ZIP.', 'error'); })
      .then(function () { if (boton) { boton.disabled = false; boton.innerHTML = antes; } });
  }

  // --- v18: catálogo editable -------------------------------------------------------------------
  function cargarCatalogo() {
    api('respaldoCatalogo').then(function (r) {
      if (!r.ok) { aviso(r.message || 'No se pudo cargar el catálogo.', 'error'); return; }
      cat_ = r.data; if (vista_ === 'bandeja' && seccion_ === 'catalogo') pintar();
    });
  }
  function trasCatalogo(r, msj) {
    if (!r.ok) return r;
    cat_ = r.data; if (msj) aviso(msj);
    // Lo que se ofrece al crear un pedido cambia: se recarga en silencio.
    api('respaldoDatos').then(function (x) { if (x.ok) { datos_ = x.data; if (vista_ === 'bandeja') pintar(); } });
    if (vista_ === 'bandeja') pintar();
    return r;
  }
  /** Tarjeta con título y botones a la derecha (U.card solo admite un enlace). */
  function cardAcc(o) {
    return '<section class="sx2-card sx2-entra' + (o.sinRelleno ? ' sx2-card--sin-relleno' : '') + '"><div class="sx2-card__cab rd2-card-cab"><h2 class="sx2-card__titulo">' +
      U.ico(o.icono, 18) + esc(o.titulo) + '</h2>' + (o.acciones || '') + '</div>' + o.cuerpo + '</section>';
  }
  function catalogoHtml() {
    if (!cat_) return U.card({ cuerpo: U.esqueleto('tabla', 6) });
    var tipos = cat_.tipos;
    var filas = tipos.map(function (t, i) {
      return '<tr class="' + (t.activo ? '' : 'rd2-inactivo') + '"><td class="rd2-orden">' +
        '<button type="button" class="rd2-mini js-rd-tipo-mover" data-id="' + esc(t.tipo_id) + '" data-dir="-1" aria-label="Subir ' + esc(t.nombre) + '"' + (i === 0 ? ' disabled' : '') + '>' + U.ico('arriba', 14) + '</button>' +
        '<button type="button" class="rd2-mini js-rd-tipo-mover" data-id="' + esc(t.tipo_id) + '" data-dir="1" aria-label="Bajar ' + esc(t.nombre) + '"' + (i === tipos.length - 1 ? ' disabled' : '') + '>' + U.ico('abajo', 14) + '</button></td>' +
        '<td><div class="rd2-cli"><b>' + esc(t.nombre) + (t.fijo ? ' <span class="rd2-tenue">(siempre va)</span>' : '') + '</b><span>' + esc(t.ayuda || '—') + '</span></div></td>' +
        '<td>' + esc(t.grupo) + '</td>' +
        '<td>' + (t.respuesta_tipo ? '<div class="rd2-cli"><b>' + esc(RESP_TXT[t.respuesta_tipo]) + '</b><span>«' + esc(t.pregunta) + '»</span></div>' : '<span class="rd2-tenue">—</span>') + '</td>' +
        '<td>' + U.badge(t.activo ? 'Activo' : 'Desactivado', t.activo ? 'ok' : 'neutro') + '</td>' +
        '<td class="rd2-tenue">' + (t.usos ? t.usos + (t.usos === 1 ? ' pedido' : ' pedidos') : 'sin uso') + '</td>' +
        '<td class="rd2-acc"><button type="button" class="rd2-mini js-rd-tipo-editar" data-id="' + esc(t.tipo_id) + '" aria-label="Editar ' + esc(t.nombre) + '" title="Editar">' + U.ico('editar', 14) + '</button>' +
        (t.fijo ? '' : '<button type="button" class="rd2-mini rd2-mini--peligro js-rd-tipo-eliminar" data-id="' + esc(t.tipo_id) + '" aria-label="Eliminar ' + esc(t.nombre) + '" title="Eliminar">' + U.ico('basura', 14) + '</button>') + '</td></tr>';
    }).join('');
    var nombreTipo = {}; tipos.forEach(function (t) { nombreTipo[t.tipo_id] = t.nombre; });
    var plantillas = cat_.plantillas.length ? '<ul class="rd2-plantillas">' + cat_.plantillas.map(function (pl) {
      return '<li class="' + (pl.activo ? '' : 'rd2-inactivo') + '"><div class="rd2-plantillas__txt"><b>' + esc(pl.nombre) + (pl.activo ? '' : ' <span class="rd2-tenue">(desactivada)</span>') + '</b>' +
        '<span class="rd2-plantillas__docs">' + pl.tipos.map(function (x) { return '<i class="' + (x.obligatorio ? 'es-obl' : '') + '">' + esc(nombreTipo[x.tipo_id] || '?') + '</i>'; }).join('') + '<i class="es-otros">Otros documentos</i></span></div>' +
        '<div class="rd2-acc">' + U.boton({ texto: 'Editar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-rd-pl-editar', datos: { id: pl.id } }) +
        U.boton({ texto: 'Eliminar', icono: 'basura', sm: true, variante: 'fantasma', clase: 'js-rd-pl-eliminar', datos: { id: pl.id } }) + '</div></li>';
    }).join('') + '</ul>' : U.vacio({ icono: 'lista', titulo: 'Sin plantillas', texto: 'Crea una para marcar de una vez los documentos de siempre.' });
    return '<p class="rd2-aviso-cat">' + U.ico('info', 16) + ' Lo que cambies aquí vale para los pedidos <b>nuevos</b>. Los pedidos ya creados guardan su propia copia y no cambian.</p>' +
      cardAcc({ titulo: 'Documentos que se pueden pedir', icono: 'documento', acciones: U.boton({ texto: 'Nuevo documento', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-rd-tipo-nuevo' }), sinRelleno: true,
        cuerpo: '<div class="sx2-tabla-wrap"><table class="sx2-tabla rd2-cat"><thead><tr><th><span class="rd2-oculto">Orden</span></th><th>Documento y ayuda para el cliente</th><th>Carpeta</th><th>Pregunta al cliente</th><th>Estado</th><th>Uso</th><th><span class="rd2-oculto">Acciones</span></th></tr></thead><tbody>' + filas + '</tbody></table></div>' }) +
      cardAcc({ titulo: 'Plantillas', icono: 'lista', acciones: U.boton({ texto: 'Nueva plantilla', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-rd-pl-nueva' }),
        cuerpo: '<p class="rd2-nota">Al crear un pedido, la plantilla marca de una vez sus documentos (en negrita, los obligatorios). «Otros documentos» va siempre.</p>' + plantillas }) +
      departamentosHtml();
  }
  // v19: departamentos que piden (el cliente ve el departamento, no el nombre de la persona).
  function departamentosHtml() {
    var lista = cat_.departamentos || [];
    var filas = '<ul class="rd2-plantillas">' + lista.map(function (d, i) {
      return '<li><div class="rd2-plantillas__txt"><b>' + esc(d) + '</b>' + (i === 0 ? '<span class="rd2-tenue">Se propone primero en un pedido nuevo</span>' : '') + '</div><div class="rd2-acc">' +
        '<button type="button" class="rd2-mini js-rd-dep-mover" data-i="' + i + '" data-dir="-1" aria-label="Subir ' + esc(d) + '"' + (i === 0 ? ' disabled' : '') + '>' + U.ico('arriba', 14) + '</button>' +
        '<button type="button" class="rd2-mini js-rd-dep-mover" data-i="' + i + '" data-dir="1" aria-label="Bajar ' + esc(d) + '"' + (i === lista.length - 1 ? ' disabled' : '') + '>' + U.ico('abajo', 14) + '</button>' +
        U.boton({ texto: 'Editar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-rd-dep-editar', datos: { i: i } }) +
        (lista.length > 1 ? U.boton({ texto: 'Eliminar', icono: 'basura', sm: true, variante: 'fantasma', clase: 'js-rd-dep-eliminar', datos: { i: i } }) : '') + '</div></li>';
    }).join('') + '</ul>';
    return cardAcc({ titulo: 'Departamentos que piden', icono: 'usuarios', acciones: U.boton({ texto: 'Nuevo departamento', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-rd-dep-nuevo' }),
      cuerpo: '<p class="rd2-nota">El cliente ve «Te lo pide el Departamento de…» en su enlace, en WhatsApp y en el correo, en vez del nombre de quien crea el pedido. Cambiar un nombre no cambia los pedidos ya creados.</p>' + filas });
  }
  function guardarDepartamentos(lista, msj) {
    return api('respaldoGuardarDepartamentos', { departamentos: lista }).then(function (r) { if (!r.ok) aviso(r.message, 'error'); else trasCatalogo(r, msj); return r; });
  }
  function departamentoForm(i) {
    var lista = (cat_.departamentos || []).slice(), actual = i == null ? '' : lista[i];
    U.formulario({
      titulo: i == null ? 'Nuevo departamento' : 'Editar departamento', boton: 'Guardar',
      campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="60" required value="' + esc(actual) + '" placeholder="Ej.: Departamento de Remuneraciones">', 'Así lo lee el cliente: «Te lo pide el Departamento de…».'),
      preparar: function (d) { d.nombre = String(d.nombre || '').trim(); return d.nombre.length >= 3 ? d : 'Escribe el nombre del departamento.'; },
      enviar: function (d) { if (i == null) lista.push(d.nombre); else lista[i] = d.nombre; return api('respaldoGuardarDepartamentos', { departamentos: lista }).then(function (r) { return trasCatalogo(r); }); },
      aviso: i == null ? 'Departamento agregado.' : 'Departamento actualizado.'
    });
  }
  function cambiarDepartamentoForm() {
    var p = det_, lista = (datos_ && datos_.departamentos) || (cat_ && cat_.departamentos) || [];
    U.formulario({
      titulo: 'Quién pide este pedido', boton: 'Guardar',
      campos: U.campo('Lo pide', '<select class="sx2-select" name="departamento">' + lista.map(function (d) { return '<option' + (d === p.departamento ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>', 'El cliente lo ve en su enlace la próxima vez que lo abra.'),
      enviar: function (d) { return api('respaldoGestionarPedido', { pedido_id: p.pedido_id, accion: 'DEPARTAMENTO', departamento: d.departamento }); },
      aviso: 'Listo: el cliente verá el departamento nuevo.',
      listo: function (r) { tras(r); }
    });
  }
  function tipoForm(t) {
    t = t || { nombre: '', ayuda: '', grupo: 'Otros', respuesta_tipo: '', pregunta: '', activo: true };
    var grupos = cat_.grupos.slice(); if (t.grupo && grupos.indexOf(t.grupo) === -1) grupos.push(t.grupo);
    U.formulario({
      titulo: t.tipo_id ? 'Editar documento' : 'Nuevo documento', boton: 'Guardar',
      campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="80" required value="' + esc(t.nombre) + '" placeholder="Ej.: Cartolas bancarias">', 'Así lo ve el cliente en su enlace.') +
        U.campo('Ayuda para el cliente', '<textarea class="sx2-input rd2-area" name="ayuda" maxlength="200" rows="2" placeholder="Ej.: PDF que descargas del banco, uno por cuenta.">' + esc(t.ayuda) + '</textarea>') +
        U.campo('Carpeta del expediente', '<select class="sx2-select" name="grupo">' + grupos.map(function (g) { return '<option' + (g === t.grupo ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select>', 'Ordena la documentación del cliente.') +
        U.campo('El cliente responde', '<select class="sx2-select" name="respuesta_tipo">' + Object.keys(cat_.respuestas).map(function (k) { return '<option value="' + k + '"' + (k === (t.respuesta_tipo || '') ? ' selected' : '') + '>' + esc(cat_.respuestas[k]) + '</option>'; }).join('') + '</select>',
          'Además de subir archivos. «Monto en pesos»: p. ej. cuánto retiraron los socios.') +
        U.campo('Pregunta', '<input class="sx2-input" name="pregunta" maxlength="120" value="' + esc(t.pregunta) + '" placeholder="Ej.: ¿Cuánto retiraron en total?">', 'Solo si el cliente responde algo.') +
        (t.fijo ? '' : '<label class="rd2-check-form"><input type="checkbox" name="activo" value="1"' + (t.activo ? ' checked' : '') + '> Activo: se puede pedir en pedidos nuevos</label>'),
      preparar: function (d, form) {
        if (d.respuesta_tipo && !d.pregunta) return 'Escribe la pregunta que verá el cliente, o elige «Sin pregunta».';
        d.activo = t.fijo ? true : !!(form.querySelector('[name=activo]') || {}).checked;
        if (t.tipo_id) d.tipo_id = t.tipo_id;
        return d;
      },
      enviar: function (d) { return api('respaldoGuardarTipo', d).then(function (r) { return trasCatalogo(r); }); },
      aviso: t.tipo_id ? 'Documento actualizado.' : 'Documento agregado al catálogo.'
    });
  }
  function plantillaForm(pl) {
    pl = pl || { nombre: '', tipos: [], activo: true };
    var sel = {}; pl.tipos.forEach(function (x) { sel[x.tipo_id] = x; });
    var tipos = cat_.tipos.filter(function (t) { return t.activo && !t.fijo; });
    U.formulario({
      titulo: pl.id ? 'Editar plantilla' : 'Nueva plantilla', boton: 'Guardar', ancho: true,
      campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="60" required value="' + esc(pl.nombre) + '" placeholder="Ej.: Cierre anual">') +
        '<fieldset class="rd2-pl-docs"><legend>Documentos</legend>' + porGrupo(tipos).map(function (g) {
          return '<p class="rd2-docs__g">' + esc(g.grupo) + '</p>' + g.lista.map(function (t) {
            var s = sel[t.tipo_id];
            return '<div class="rd2-pl-doc"><label><input type="checkbox" class="js-pl-sel" value="' + esc(t.tipo_id) + '"' + (s ? ' checked' : '') + '> ' + esc(t.nombre) + '</label>' +
              '<label class="rd2-tenue"><input type="checkbox" class="js-pl-obl" value="' + esc(t.tipo_id) + '"' + (s && s.obligatorio ? ' checked' : '') + '> obligatorio</label></div>';
          }).join('');
        }).join('') + '</fieldset>' +
        '<label class="rd2-check-form"><input type="checkbox" name="activo" value="1"' + (pl.activo ? ' checked' : '') + '> Activa: aparece al crear un pedido</label>',
      preparar: function (d, form) {
        var obl = {}; Array.prototype.forEach.call(form.querySelectorAll('.js-pl-obl:checked'), function (x) { obl[x.value] = true; });
        d.tipos = Array.prototype.map.call(form.querySelectorAll('.js-pl-sel:checked'), function (x) { return { tipo_id: x.value, obligatorio: !!obl[x.value] }; });
        if (!d.tipos.length) return 'Marca al menos un documento.';
        d.activo = !!form.querySelector('[name=activo]').checked;
        if (pl.id) d.plantilla_id = pl.id;
        return d;
      },
      enviar: function (d) { return api('respaldoGuardarPlantilla', d).then(function (r) { return trasCatalogo(r); }); },
      aviso: pl.id ? 'Plantilla actualizada.' : 'Plantilla creada.'
    });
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
    else if (cl.contains('js-rd-volver')) { vista_ = 'bandeja'; det_ = null; abierto_ = ''; visor_ = ''; exp_ = null; expClave_ = ''; if (!datos_) cargar(); else pintar(); }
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
    // v18
    else if (cl.contains('js-rd-sec')) { seccion_ = t.dataset.sec; pintar(); }
    else if (cl.contains('js-rd-ir-catalogo')) { seccion_ = 'catalogo'; vista_ = 'bandeja'; nuevo_ = null; pintar(); }
    else if (cl.contains('js-rd-exp')) { visor_ = ''; if (t.dataset.clave) abrirExpediente(t.dataset.clave); }
    else if (cl.contains('js-rd-volver-cli')) { vista_ = 'bandeja'; seccion_ = 'clientes'; exp_ = null; expClave_ = ''; pintar(); }
    else if (cl.contains('js-rd-nuevo-cli')) iniciarNuevo(t.dataset.id);
    else if (cl.contains('js-rd-exp-anio')) { expAnio_ = t.dataset.anio || ''; pintarExpediente(); }
    else if (cl.contains('js-rd-exp-modo')) { expModo_ = t.dataset.id; pintarExpediente(); }
    else if (cl.contains('js-rd-zip')) { ev.preventDefault(); descargarZip(t.dataset.pedido ? { pedido_id: t.dataset.pedido } : { clave: t.dataset.clave, anio: t.dataset.anio || '' }, t); }
    else if (cl.contains('js-rd-recordar')) { api('respaldoAnotarRecordatorio', { pedido_id: t.dataset.id }).then(function () { refrescar(); }); }
    else if (cl.contains('js-rd-tipo-nuevo')) tipoForm();
    else if (cl.contains('js-rd-tipo-editar')) tipoForm(cat_.tipos.filter(function (x) { return x.tipo_id === t.dataset.id; })[0]);
    else if (cl.contains('js-rd-tipo-mover')) api('respaldoMoverTipo', { tipo_id: t.dataset.id, dir: Number(t.dataset.dir) }).then(function (r) { if (!r.ok) aviso(r.message, 'error'); else trasCatalogo(r); });
    else if (cl.contains('js-rd-tipo-eliminar')) {
      var tt = cat_.tipos.filter(function (x) { return x.tipo_id === t.dataset.id; })[0];
      U.confirmar({ titulo: 'Eliminar «' + tt.nombre + '»', texto: 'Sale del catálogo y de las plantillas.' + (tt.usos ? ' Los ' + tt.usos + ' pedidos que ya lo tienen no cambian.' : '') + ' Si solo quieres dejar de ofrecerlo por un tiempo, mejor desactívalo.', boton: 'Eliminar', peligro: true })
        .then(function (si) { if (si) api('respaldoEliminarTipo', { tipo_id: tt.tipo_id }).then(function (r) { if (!r.ok) aviso(r.message, 'error'); else trasCatalogo(r, 'Documento eliminado del catálogo.'); }); });
    }
    else if (cl.contains('js-rd-dep-nuevo')) departamentoForm(null);
    else if (cl.contains('js-rd-dep-editar')) departamentoForm(Number(t.dataset.i));
    else if (cl.contains('js-rd-dep-mover')) {
      var ld = cat_.departamentos.slice(), a = Number(t.dataset.i), b = a + Number(t.dataset.dir);
      if (b >= 0 && b < ld.length) { var x = ld[a]; ld[a] = ld[b]; ld[b] = x; guardarDepartamentos(ld); }
    }
    else if (cl.contains('js-rd-dep-eliminar')) {
      var le = cat_.departamentos.slice(), nd = le[Number(t.dataset.i)];
      U.confirmar({ titulo: 'Eliminar «' + nd + '»', texto: 'Deja de ofrecerse en los pedidos nuevos. Los pedidos que ya lo tienen siguen mostrándolo.', boton: 'Eliminar', peligro: true })
        .then(function (si) { if (si) { le.splice(le.indexOf(nd), 1); guardarDepartamentos(le, 'Departamento eliminado.'); } });
    }
    else if (cl.contains('js-rd-depto-cambiar')) cambiarDepartamentoForm();
    else if (cl.contains('js-rd-pl-nueva')) plantillaForm();
    else if (cl.contains('js-rd-pl-editar')) plantillaForm(cat_.plantillas.filter(function (x) { return x.id === t.dataset.id; })[0]);
    else if (cl.contains('js-rd-pl-eliminar')) {
      var pp = cat_.plantillas.filter(function (x) { return x.id === t.dataset.id; })[0];
      U.confirmar({ titulo: 'Eliminar la plantilla «' + pp.nombre + '»', texto: 'Los documentos siguen en el catálogo; solo se borra este atajo.', boton: 'Eliminar', peligro: true })
        .then(function (si) { if (si) api('respaldoEliminarPlantilla', { plantilla_id: pp.id }).then(function (r) { if (!r.ok) aviso(r.message, 'error'); else trasCatalogo(r, 'Plantilla eliminada.'); }); });
    }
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
    else if (cl.contains('js-rd-depto')) nuevo_.departamento = t.value;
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
    } else if (cl.contains('js-rd-cli-filtro') || cl.contains('js-rd-exp-buscar')) {
      var esExp = cl.contains('js-rd-exp-buscar'), sel = esExp ? '.js-rd-exp-buscar' : '.js-rd-cli-filtro';
      if (esExp) expBusca_ = t.value; else cliBusca_ = t.value;
      clearTimeout(tBusca);
      tBusca = setTimeout(function () { var pos = t.selectionStart; if (esExp) pintarExpediente(); else pintar(); var b = contenedor().querySelector(sel); if (b) { b.focus(); b.setSelectionRange(pos, pos); } }, 200);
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
