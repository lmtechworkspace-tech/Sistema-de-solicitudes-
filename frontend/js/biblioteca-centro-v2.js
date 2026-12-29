/**
 * biblioteca-centro-v2.js — la portada de la Biblioteca y la página de cada empresa (27-12-2026).
 *
 * Se baja por niveles, y cada nivel se presenta con una portada antes de entrar:
 *   #/biblioteca/centro                       portada: empresas, áreas y lo último
 *   #/biblioteca/empresa:gde                  la presentación de la empresa y sus secciones
 *   #/biblioteca/empresa:gde:flyers           una sección, con sus grupos
 *   #/biblioteca/empresa:gde:flyers:impresos  un grupo, con su material
 *
 * El material viene de getCentroBiblioteca (backend/logica/bibliotecaCentro.js); los videos con
 * código siguen en getBiblioteca y aquí se suman a la empresa de su marca. Todo son links.
 * Marketing, Comercial, Mascotas, Ideas, Comentarios, Contactos y Por fecha están en
 * biblioteca-espacios-v2.js y usan las piezas de pantalla de aquí (SigsoBiblioCentro.util).
 * Las claves no pasan por aquí: el botón abre el módulo Credenciales a quien tiene acceso.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = {}, d_ = null;
  var emp_ = '', sec_ = '', gru_ = '', rama_ = '', orden_ = '', busca_ = '', abiertos_ = {}, espera_ = null;
  var TOPE = 24;
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var FORMATO = { video: ['Video', 'camara'], imagen: ['Imagen', 'imagen'], pdf: ['PDF', 'documento'], presentacion: ['Presentación', 'panel'], documento: ['Documento', 'documento'], planilla: ['Planilla', 'tabla'],
    web: ['Página web', 'enlace'], zip: ['Archivo ZIP', 'caja'], editable: ['Editable', 'editar'], carpeta: ['Carpeta', 'carpeta'], dia: ['Día', 'calendario'], archivo: ['Archivo', 'adjunto'] };
  // Íconos de cada red, dibujados aquí (el set de SIGSO no trae marcas).
  var RED_SVG = {
    facebook: '<path d="M14 8.5h2.5V5H14c-2.5 0-4 1.6-4 4v2H7.5v3.5H10V22h3.5v-7.5h2.7l.6-3.5h-3.3V9.3c0-.5.2-.8.5-.8z" fill="currentColor"/>',
    instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="7" r="1.3" fill="currentColor"/>',
    linkedin: '<path d="M4 9h3.6v11H4zM5.8 3.6a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2zM10 9h3.4v1.6c.6-1 1.8-1.9 3.5-1.9 3 0 4.1 1.9 4.1 4.8V20h-3.6v-5.8c0-1.4-.4-2.4-1.7-2.4-1.5 0-2.1 1.1-2.1 2.6V20H10z" fill="currentColor"/>',
    whatsapp: '<path d="M4 20l1.2-3.9A8.2 8.2 0 1 1 8.3 19z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.2 8.2c-.7.6-.6 2 .9 3.8s3.2 2.500 4.400 1.900c.7-.4.8-1.100.300-1.500l-1.300-.8-.9.8c-1-.4-1.700-1.200-2.100-2.100l.7-.9-.7-1.300c-.3-.4-.9-.3-1.300.1z" fill="currentColor"/>',
    web: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.6 5.2 3.6 8.5s-1 6.1-3.6 8.5c-2.6-2.4-3.6-5.2-3.6-8.5s1-6.1 3.6-8.5z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    youtube: '<path d="M21.6 7.6a2.6 2.6 0 0 0-1.8-1.8C18.2 5.4 12 5.4 12 5.4s-6.200 0-7.800.4A2.600 2.600 0 0 0 2.400 7.600 27 27 0 0 0 2 12c0 1.500.1 3 .4 4.400a2.600 2.600 0 0 0 1.800 1.800c1.600.4 7.800.4 7.800.4s6.200 0 7.800-.4a2.600 2.600 0 0 0 1.800-1.800c.3-1.400.4-2.900.4-4.400s-.1-3-.4-4.400zM10 15V9l5.200 3z" fill="currentColor"/>',
    tiktok: '<path d="M15 3h-3v12a2.500 2.500 0 1 1-2.500-2.500V9.400A5.600 5.600 0 1 0 15 15V9.200a7 7 0 0 0 4 1.300V7.400a4 4 0 0 1-4-4.400z" fill="currentColor"/>'
  };
  function icoRed(r, t) { return '<svg viewBox="0 0 24 24" width="' + (t || 18) + '" height="' + (t || 18) + '" aria-hidden="true">' + (RED_SVG[r] || RED_SVG.web) + '</svg>'; }

  function normal(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function num(n) { return Number(n || 0).toLocaleString('es-CL'); }
  function plural(n, uno, varios) { return num(n) + ' ' + (n === 1 ? uno : varios); }
  function admin() { return !!(d_ && d_.puede_administrar); }
  function nombreDe(lista, id) { var x = (lista || []).filter(function (y) { return y[0] === id; })[0]; return x ? x[1] : ''; }
  function hrefDe(v) { return '#/biblioteca/' + v; }

  function iso(v) { return /^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : ''; }
  function fechaTexto(v, corta) { if (!iso(v)) return ''; var p = v.split('-'); return Number(p[2]) + ' ' + (corta ? MESES[p[1] - 1].slice(0, 3) : 'de ' + MESES[p[1] - 1]) + (corta ? ' ' : ' de ') + p[0]; }
  function slug(v) { return normal(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'otros'; }

  // --- Los videos con código, vistos como piezas de su empresa ------------------------------
  function deVideo(m) {
    var interno = m.empresa === 'Interno';
    var e = (d_.empresas || []).filter(function (x) { return x.marca_video && x.marca_video === (interno ? 'interno' : m.marca); })[0];
    if (!e) return null;
    var s = interno ? 'capacitacion' : m.uso === 'redes' || m.tipo === 'redes' ? 'publicaciones' : m.uso === 'capacitar' || m.uso === 'duda' || m.tipo === 'capacitacion' || m.tipo === 'soporte' || m.tipo === 'curso' ? 'capacitacion' : 'videos';
    var texto = normal(m.titulo + ' ' + (m.publico || '') + ' ' + (m.grupo || ''));
    var r = m.rubro === 'agricola' || /agricol/.test(texto) ? 'agricola' : m.rubro === 'municipal' || /municip/.test(texto) ? 'municipal' : m.rubro === 'construccion' || /constructora|precon|ecomac/.test(texto) ? 'constructoras' : e.empresa_id === 'homepymes' ? 'digital' : '';
    if (!e.ramas.some(function (x) { return x.id === r; })) r = '';
    return { id: 'v:' + m.material_id, e: e.empresa_id, s: s, r: r, t: m.titulo, f: 'video', video: m, fm: iso(m.version_fecha), c: iso(m.creado_en),
      g: s === 'publicaciones' ? 'Reels oficiales' : interno ? 'Procesos internos' : s === 'videos' ? 'Videos oficiales' : m.uso === 'duda' || m.tipo === 'soporte' ? 'Respuestas a dudas (cápsulas)' : 'Tutoriales y cursos' };
  }
  var memo_ = { d: null, m: null, lista: [] };
  function piezas() {
    var mats = ctx_.materiales ? ctx_.materiales() : [];
    if (memo_.d === d_ && memo_.n === mats.length && memo_.m === (ctx_.version ? ctx_.version() : 0)) return memo_.lista;
    memo_ = { d: d_, n: mats.length, m: ctx_.version ? ctx_.version() : 0, lista: mats.map(deVideo).filter(Boolean).concat(d_.piezas) };
    return memo_.lista;
  }
  function empresas() {
    return d_.empresas.filter(function (e) { return !e.solo_con_material || piezas().some(function (p) { return p.e === e.empresa_id; }); });
  }
  function empresa(id) { return d_.empresas.filter(function (e) { return e.empresa_id === id; })[0]; }
  function cuenta(lista) {
    var r = {}; lista.forEach(function (p) { r[p.s] = (r[p.s] || 0) + 1; }); return r;
  }

  // --- Qué es cada cosa, en una línea ----------------------------------------------------------
  var SEC = {
    videos: ['camara', 'Para mostrar qué hace y enviarlo a un cliente.'], presentaciones: ['panel', 'Para una reunión: presentaciones y brochures.'],
    flyers: ['imagen', 'Para imprimir o mandar como imagen.'], publicaciones: ['megafono', 'Reels, carruseles y estados listos para las redes.'],
    catalogos: ['libro', 'Todo lo que ofrece, servicio por servicio.'], capacitacion: ['medalla', 'Para aprender a usarlo o enseñarlo.'],
    mascotas: ['corazon', 'El personaje de la marca y sus stickers.'], logos: ['destello', 'Logos, colores y manual de marca.'],
    fotos: ['imagen', 'Fotos reales y capturas de pantalla.'], documentos: ['documento', 'Guías, planillas y textos de trabajo.']
  };
  var GRUPO = [
    [/^cap[ií]tulo /, 'Los reels de esta entrevista, para publicar.'], [/cap[ií]tulos completos/, 'La entrevista entera, de principio a fin.'],
    [/gde presenta/, 'Presentaciones de GDE para mostrar en vivo. Pide ingresar con tu cuenta.'],
    [/videos oficiales/, 'Los aprobados. Si dudas cuál mandar, parte por estos.'], [/reels oficiales/, 'Los reels aprobados, uno por uno.'],
    [/respuestas a dudas/, 'Videos cortos que contestan una sola pregunta del cliente.'], [/tutoriales/, 'Paso a paso, para aprender un módulo completo.'],
    [/procesos internos|finanzas en sigso/, 'Cómo se hace por dentro. No se envía a clientes.'], [/testimonios/, 'Obras que ya la usan cuentan cómo les fue.'],
    [/videos por portal/, 'Un video corto para cada portal: contratistas, licitaciones y profesionales.'], [/videos de presentaci/, 'Quién es la empresa y qué hace, en un video.'],
    [/estados de whatsapp/, 'Lo que se publica cada día en el estado, ordenado por mes.'], [/fechas importantes/, 'Saludos y piezas para feriados y días especiales.'],
    [/recordatorios mensuales/, 'Avisos que se repiten todos los meses: imposiciones, IVA y pagos.'], [/publicaciones de /, 'Lo que salió ese mes, en historia y en publicación cuadrada.'],
    [/en terreno/, 'Visitas del equipo a los clientes.'], [/^lanzamiento/, 'Las piezas con que se presentó la plataforma.'],
    [/alertas de cuenta/, 'Avisos cortos para cada día antes del lanzamiento.'], [/cuenta regresiva/, 'Una carpeta por día, desde que faltan ocho hasta el lanzamiento.'],
    [/serie por rubro/, 'La misma idea contada para cada rubro.'], [/carruseles/, 'Carruseles, frases y preguntas para conversar en redes.'],
    [/antes vs/, 'Cómo se trabajaba antes y cómo se trabaja ahora.'], [/gestyn/, 'La mascota de GDE en imágenes y reels.'],
    [/brochures/, 'Folletos con los servicios, para dejar o adjuntar.'], [/^presentaciones/, 'Para proyectar o compartir en una reunión.'],
    [/^servicios/, 'Una imagen por servicio, para mandar por WhatsApp.'], [/im[aá]genes por portal/, 'Imágenes de cada portal, para mandar o publicar.'],
    [/^impresos/, 'Pendones, afiches y trípticos listos para la imprenta.'], [/tarjetas de presentaci/, 'Diseño de las tarjetas del equipo.'],
    [/elementos de protecci/, 'Imágenes de elementos de protección personal.'], [/^portadas/, 'La imagen con que se presenta cada capítulo.'],
    [/^logos/, 'En color, en blanco y editables.'], [/manual de marca|paleta/, 'Cómo usar el logo, los colores y las letras.'], [/perfil y portadas/, 'Las fotos de perfil y las portadas de cada red.'],
    [/capturas de/, 'Pantallas de la plataforma, para mostrar cómo se ve.'], [/banco de im|fotos de camp/, 'Fotos para usar en piezas nuevas.'],
    [/capacitaciones|grabaciones/, 'Grabaciones de capacitaciones completas.'], [/textos para publicar/, 'Los textos que acompañan cada pieza.'],
    [/gu[ií]as de campa/, 'Cómo usar las piezas de la campaña y en qué orden.'], [/flujo de publicaciones|programaci/, 'Qué se publica cada día.'],
    [/formularios/, 'Formularios y planillas para completar.'], [/uso interno/, 'Material de apoyo del equipo. No se envía a clientes.'],
    [/carpetas de trabajo/, 'Versiones y copias. Para enviar, usa los oficiales.'], [/editables/, 'Los archivos originales, para modificarlos.'], [/cat[aá]logo/, 'Todos los servicios, en línea.'],
    [/^reels/, 'Videos cortos y verticales para redes.'], [/linkedin/, 'Publicaciones preparadas para LinkedIn.'], [/calendarios/, 'Fechas de pago y de publicación.']
  ];
  function queEs(g, s) { var n = normal(g); for (var i = 0; i < GRUPO.length; i++) if (GRUPO[i][0].test(g.toLowerCase()) || GRUPO[i][0].test(n)) return GRUPO[i][1]; return (SEC[s] || ['', ''])[1]; }

  /** Lo escrito para un apartado, de lo más particular a lo general: grupo, sección de esa empresa, sección. */
  function infoDe(claves) {
    var r = {}; claves.forEach(function (k) { var x = (d_.info || {})[k] || {}; Object.keys(x).forEach(function (c) { if (!r[c]) r[c] = x[c]; }); }); return r;
  }
  function deQue(e, s, g) {
    var i = d_.info || {}, k = e.empresa_id + ':' + s, x = i['gru:' + k + ':' + slug(g || '')];
    if (g) return (x && x.de_que) || queEs(g, s);
    return infoDe(['emp:' + k, 'sec:' + s]).de_que || (SEC[s] || ['', ''])[1];
  }

  // --- Portadas ----------------------------------------------------------------------------------
  // Blanco o casi negro, lo que se lea mejor sobre el color de la marca.
  function tinta(c) {
    var v = [1, 3, 5].map(function (i) { var x = parseInt(c.slice(i, i + 2), 16) / 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); });
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .3 ? '#14181c' : '#ffffff';
  }
  function color(e) { return e && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#4a5568'; }
  // El verde lima de la campaña de GDE: es donde se apoya Gestyn, que sobre el verde oscuro se pierde.
  var ACENTO = { gde: '#b4f461' };
  function vars(e) { var c = color(e), a = e && ACENTO[e.empresa_id]; return '--bc-c:' + c + ';--bc-t:' + tinta(c) + (a ? ';--bc-a:' + a : ''); }
  // Drive entrega el primer cuadro del video: si sale negro, blanco o plano, se queda la portada dibujada.
  var sirve_ = {};
  function varia(img) {
    var c = document.createElement('canvas'); c.width = 48; c.height = 30;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 48, 30);
    var d = x.getImageData(0, 0, 48, 30).data, n = d.length / 4, a = 0, b = 0;
    for (var i = 0; i < d.length; i += 4) { var l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; a += l; b += l * l; }
    return Math.sqrt(Math.max(0, b / n - (a / n) * (a / n)));
  }
  function imagen(p, ancho) {
    if (p.p) return '';
    var url = p.video ? (ctx_.imagen ? ctx_.imagen(p.video) : '') : p.m ? 'https://lh3.googleusercontent.com/d/' + p.m + '=w' + (ancho || 480) + (p.s === 'mascotas' ? '-pp' : '') : ''; // -pp: respeta el fondo transparente
    if (!url || sirve_[url] === false) return '';
    var medir = p.f === 'video' && !/^assets\//.test(url);
    return '<img class="js-bc-img' + (sirve_[url] || !medir ? ' ok' : '') + '" src="' + U.esc(url) + '" alt="" loading="lazy" decoding="async" draggable="false"' + (medir ? ' data-medir="1" crossorigin="anonymous"' : '') + ' referrerpolicy="no-referrer" />';
  }
  function entera(p) { return p.f === 'imagen' || p.f === 'editable' || p.s === 'logos' || p.s === 'mascotas'; }
  /** La portada de una pieza: su imagen o, si no tiene, una dibujada con el color de la empresa. */
  function caratula(p, mini) {
    var f = FORMATO[p.f] || FORMATO.archivo, claro = p.s === 'logos' && /blanco/i.test(p.t);
    return '<span class="bc-cov bc-cov--' + U.esc(p.f) + (entera(p) ? ' bc-cov--entera' : '') + (claro ? ' bc-cov--oscura' : '') + '" style="' + vars(empresa(p.e)) + '">' +
      '<span class="bc-cov__dib">' + U.ico(f[1], mini ? 20 : 22) + '<strong>' + U.esc(p.t) + '</strong>' + '</span>' + imagen(p, mini ? 320 : 480) + '</span>';
  }
  /** Tres hojas que asoman: así se ve de qué es un grupo antes de abrirlo. */
  function pila(lista) {
    var con = lista.filter(function (p) { return (p.m || p.video) && !p.p; }), paso = Math.max(1, Math.floor(con.length / 3));
    var l = con.filter(function (p, i) { return i % paso === 0; }).slice(0, 3);
    for (var i = 0; l.length < Math.min(3, lista.length) && i < lista.length; i++) if (l.indexOf(lista[i]) === -1) l.push(lista[i]);
    return '<span class="bc-pila bc-pila--' + l.length + '" aria-hidden="true">' + l.map(function (p) { return '<span class="bc-hoja">' + caratula(p, true) + '</span>'; }).join('') + '</span>';
  }
  /** Tarjeta que abre un nivel: sección, grupo o empresa vista desde otra pantalla. */
  function puerta(o) {
    return '<a class="bc-puerta" style="' + vars(o.e) + '" href="' + hrefDe(o.ruta) + '" data-bcir="' + U.esc(o.ruta) + '">' + pila(o.lista) +
      '<span class="bc-puerta__txt"><b>' + U.esc(o.titulo) + '</b><span>' + U.esc(o.sub || '') + '</span><small>' + U.esc(o.cuenta || plural(o.lista.length, 'material', 'materiales')) + '</small></span></a>';
  }

  // --- Piezas de pantalla ---------------------------------------------------------------------
  function logo(e, clase) {
    return '<span class="bc-logo' + (clase ? ' ' + clase : '') + '">' + (e.logo ? '<img src="' + U.esc(e.logo) + '" alt="" loading="lazy" referrerpolicy="no-referrer" />' : '<b style="color:' + U.esc(e.color) + '">' + U.esc(e.nombre) + '</b>') + '</span>';
  }
  function estadoRed(r) { return nombreDe(d_.estados_red, r.estado); }
  function chipRed(r, conTexto) {
    var nombre = nombreDe(d_.redes, r.red), t = nombre + ': ' + estadoRed(r).toLowerCase();
    var dentro = icoRed(r.red, conTexto ? 18 : 16) + (conTexto ? '<span>' + U.esc(nombre) + '<small>' + U.esc(estadoRed(r)) + '</small></span>' : '');
    return r.url ? '<a class="bc-red bc-red--' + r.estado + (conTexto ? ' bc-red--grande' : '') + '" href="' + U.esc(r.url) + '" target="_blank" rel="noopener" title="' + U.esc(t) + '" aria-label="' + U.esc(t) + '">' + dentro + '</a>'
      : '<span class="bc-red bc-red--' + r.estado + (conTexto ? ' bc-red--grande' : '') + '" title="' + U.esc(t) + '"' + (conTexto ? '' : ' role="img" aria-label="' + U.esc(t) + '"') + '>' + dentro + '</span>';
  }
  function marcaEstado(p) {
    return (p.x ? '<span class="bc-aviso bc-aviso--' + (p.x === 'NO_PUBLICAR' ? 'no' : 'rev') + '">' + U.esc(nombreDe(d_.estados, p.x)) + '</span>' : '') +
      (p.p ? '<span class="bc-aviso" title="En Drive todavía está cerrada: solo abre con la cuenta de soporte">' + U.ico('candado', 11) + 'Cerrada en Drive</span>' : '');
  }
  function tarjeta(p, conEmpresa) {
    var A = window.SigsoBiblioAdmin;
    if (p.video) return A ? '<div class="bc-vid" data-bc="' + U.esc(p.id) + '">' + ctx_.tarjeta(p.video) + A.estrella(p) + '</div>' : ctx_.tarjeta(p.video);
    var e = conEmpresa ? empresa(p.e) : null;
    var rama = p.r ? (empresa(p.e).ramas.filter(function (x) { return x.id === p.r; })[0] || {}).nombre : '';
    var sub = [e ? e.nombre : '', (FORMATO[p.f] || FORMATO.archivo)[0], rama && !rama_ ? rama : ''].filter(Boolean).join(' · ');
    return '<article class="bc-pieza' + (A && A.elegida(p.id) ? ' es-elegida' : '') + '" role="listitem" data-bc="' + U.esc(p.id) + '"><button type="button" class="bc-pieza__abrir js-bc-abrir"><span class="bc-pieza__cov' + (p.n ? ' bc-pieza__cov--varios' : '') + '">' + caratula(p) +
      (p.f === 'video' ? '<span class="bc-pieza__play"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.4-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg></span>' : '') +
      (p.n ? '<span class="bc-pieza__n">' + U.ico('capas', 12) + plural(p.n, 'archivo', 'archivos') + '</span>' : '') + '</span>' +
      '<span class="bc-pieza__t">' + U.esc(p.t) + '</span>' + (p.d ? '<span class="bc-pieza__d">' + U.esc(p.d) + '</span>' : '') +
      '<span class="bc-pieza__s">' + U.esc(sub) + (p.fm || p.fc ? '<i>' + fechaTexto(p.fm || p.fc, true) + '</i>' : '') + '</span></button>' +
      (p.x || p.p ? '<div class="bc-pieza__av">' + marcaEstado(p) + '</div>' : '') + (A ? A.acciones(p) : '') + '</article>';
  }
  function dia(p) {
    var f = new Date(p.fe + 'T12:00:00');
    return '<button type="button" class="bc-dia js-bc-abrir" data-bc="' + U.esc(p.id) + '" title="' + U.esc(p.t + (p.p ? ' · cerrada en Drive' : '')) + '"><small>' + DIAS[f.getDay()] + '</small><b>' + f.getDate() + '</b><i>' + (p.n ? p.n : '&nbsp;') + '</i></button>';
  }
  function rejilla(lista, llave, conEmpresa) {
    var n = lista.length, tope = Number(abiertos_[llave]) || TOPE;
    var ver = n <= tope + 2 ? lista : lista.slice(0, tope);
    return '<div class="bc-rejilla" role="list">' + ver.map(function (p) { return tarjeta(p, conEmpresa); }).join('') + '</div>' +
      (ver.length < n ? '<button type="button" class="bc-mas js-bc-mas" data-k="' + U.esc(llave) + '" data-n="' + (tope + 48) + '">Ver más <small>quedan ' + num(n - ver.length) + '</small>' + U.ico('abajo', 14) + '</button>' : '');
  }
  // Los estados diarios: un calendario por mes, el más nuevo abierto.
  function porMes(lista, llave) {
    var meses = {}, orden = [];
    lista.slice().sort(function (a, b) { return a.fe < b.fe ? -1 : 1; }).forEach(function (p) { var k = p.fe.slice(0, 7); if (!meses[k]) { meses[k] = []; orden.unshift(k); } meses[k].push(p); });
    var hoy = new Date().toISOString().slice(0, 7), abierto = orden.filter(function (k) { return k <= hoy; })[0] || orden[0];
    return orden.map(function (k) {
      var id = llave + k, on = abiertos_[id] === undefined ? k === abierto : abiertos_[id];
      return '<details class="bc-mes" data-k="' + U.esc(id) + '"' + (on ? ' open' : '') + '><summary>' + MESES[Number(k.slice(5)) - 1] + ' ' + k.slice(0, 4) + '<span>' + plural(meses[k].length, 'día', 'días') + '</span></summary>' +
        '<div class="bc-dias">' + meses[k].map(dia).join('') + '</div></details>';
    }).join('');
  }
  function porGrupo(lista) {
    var g = {}, orden = [];
    lista.forEach(function (p) { var k = p.g || 'Otros'; if (!g[k]) { g[k] = []; orden.push(k); } g[k].push(p); });
    if (orden.every(function (k) { return /^cap[ií]tulo \d/i.test(k); })) orden.sort(function (a, b) { return parseInt(b.slice(9), 10) - parseInt(a.slice(9), 10); }); // el podcast: del más nuevo al primero
    return orden.map(function (k) { return { nombre: k, id: slug(k), lista: g[k] }; });
  }
  function reciente(p) { return p.fm || p.fc || p.fe || p.c || ''; }
  function ordenar(l) { return orden_ === 'nuevo' ? l.slice().sort(function (a, b) { return reciente(b).localeCompare(reciente(a)); }) : l; }

  // --- Portada -----------------------------------------------------------------------------------
  function coincide(p, palabras) {
    var e = empresa(p.e) || {}, r = p.r ? (e.ramas || []).filter(function (x) { return x.id === p.r; })[0] : null;
    var t = normal([p.t, p.g, p.d, e.nombre, r && r.nombre, nombreDe(d_.secciones, p.s), (FORMATO[p.f] || [''])[0], p.video && p.video.codigo].join(' '));
    return palabras.every(function (w) { return t.indexOf(w) !== -1; });
  }
  function resultados() {
    var w = normal(busca_).split(/\s+/).filter(Boolean);
    var l = piezas().filter(function (p) { return (!emp_ || p.e === emp_) && coincide(p, w); });
    var antes = emp_ ? '' : lugares(w);
    if (!l.length && antes) return antes;
    if (!l.length) return U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Nada con «' + busca_.trim() + '»', texto: 'Prueba con menos palabras: el nombre de la empresa, «pendón», «logo», «agrícola»…' }) });
    return antes + '<p class="bc-cuenta" role="status">' + plural(l.length, 'material', 'materiales') + '</p>' + rejilla(l, 'busca', !emp_);
  }
  /** Empresas y grupos cuyo nombre calza: a veces se busca el lugar y no una pieza. */
  function lugares(w) {
    var calza = function (t) { t = normal(t); return w.every(function (x) { return t.indexOf(x) !== -1; }); };
    var es = empresas().filter(function (e) { return calza(e.nombre); }), gs = [];
    empresas().forEach(function (e) {
      d_.secciones.forEach(function (s) { porGrupo(piezas().filter(function (p) { return p.e === e.empresa_id && p.s === s[0]; })).forEach(function (g) {
        if (g.nombre !== 'Otros' && g.lista.length > 1 && calza(g.nombre + ' ' + e.nombre) && !calza(e.nombre)) gs.push(puerta({ e: e, ruta: rutaDe(e, s[0], g.id), lista: g.lista, titulo: g.nombre, sub: e.nombre + ', ' + s[1].toLowerCase() })); }); });
    });
    return (es.length ? '<div class="bc-emps">' + es.map(tarjetaEmpresa).join('') + '</div>' : '') + (gs.length ? '<section class="bc-bloque"><h2>Grupos</h2><div class="bc-puertas">' + gs.slice(0, 8).join('') + '</div></section>' : '');
  }
  function buscador(texto) {
    return '<label class="bc-buscar">' + U.ico('lupa', 18) + '<input id="bc-busca" class="js-bc-busca" type="search" autocomplete="off" placeholder="' + U.esc(texto) + '" aria-label="' + U.esc(texto) + '" value="' + U.esc(busca_) + '" /></label>';
  }
  function mascota(id) { return (d_.mascotas || []).filter(function (m) { return m.id === id; })[0]; }
  /** La elegida en la empresa o, si no eligieron, la primera que la acompaña. */
  function mascotaDe(e) { return mascota(e.pres.mascotas[0]) || (d_.mascotas || []).filter(function (m) { return m.empresas.indexOf(e.empresa_id) !== -1; })[0]; }
  function tarjetaEmpresa(e) {
    var l = piezas().filter(function (p) { return p.e === e.empresa_id; }), c = cuenta(l), m = mascotaDe(e);
    var partes = d_.secciones.filter(function (s) { return c[s[0]]; }).sort(function (a, b) { return c[b[0]] - c[a[0]]; }).slice(0, 3).map(function (s) { return s[1]; });
    return '<a class="bc-emp" style="' + vars(e) + '" href="' + hrefDe('empresa:' + e.empresa_id) + '" data-bcir="empresa:' + U.esc(e.empresa_id) + '">' +
      '<span class="bc-emp__cov">' + logo(e) + (m ? '<img class="bc-emp__mas" src="' + U.esc(m.imagen) + '" alt="" loading="lazy" referrerpolicy="no-referrer" />' : '') + '</span>' +
      '<span class="bc-emp__txt"><span class="bc-emp__tipo">' + U.esc(e.pres.tipo || 'Empresa') + '</span><b>' + U.esc(e.nombre) + '</b><span class="bc-emp__d">' + U.esc(e.pres.frase || e.descripcion || '') + '</span>' +
      '<small>' + (l.length ? plural(l.length, 'material', 'materiales') + ' · ' + U.esc(partes.join(', ')) : 'Todavía sin material') + '</small></span></a>';
  }
  function tablaMapa(lista) {
    var t = {};
    var filas = lista.map(function (e) {
      var c = cuenta(piezas().filter(function (p) { return p.e === e.empresa_id; }));
      return '<tr><th scope="row"><a href="' + hrefDe('empresa:' + e.empresa_id) + '" data-bcir="empresa:' + U.esc(e.empresa_id) + '">' + U.esc(e.nombre) + '</a></th>' + d_.secciones.map(function (s) {
        var n = c[s[0]] || 0; t[s[0]] = (t[s[0]] || 0) + n;
        return '<td>' + (n ? '<a href="' + hrefDe('empresa:' + e.empresa_id + ':' + s[0]) + '" data-bcir="empresa:' + U.esc(e.empresa_id + ':' + s[0]) + '" aria-label="' + U.esc(n + ' en ' + s[1] + ' de ' + e.nombre) + '">' + num(n) + '</a>' : '<span aria-label="Nada">–</span>') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<section class="bc-bloque"><p class="bc-bloque__sub">Toca un número para abrir esa sección. Una carpeta o un carrusel cuenta como uno.</p><div class="bc-tabla"><table><thead><tr><th scope="col">Empresa</th>' +
      d_.secciones.map(function (s) { return '<th scope="col">' + U.esc(s[1]) + '</th>'; }).join('') + '</tr></thead><tbody>' + filas + '</tbody><tfoot><tr><th scope="row">Total</th>' +
      d_.secciones.map(function (s) { return '<td>' + num(t[s[0]]) + '</td>'; }).join('') + '</tr></tfoot></table></div></section>';
  }
  function tablaRedes(lista) {
    var con = lista.filter(function (e) { return e.redes.length; });
    if (!con.length) return '';
    var cols = d_.redes.filter(function (r) { return con.some(function (e) { return e.redes.some(function (x) { return x.red === r[0]; }); }); });
    return '<section class="bc-bloque"><h2>Redes sociales y páginas</h2><p class="bc-bloque__sub">El perfil de cada empresa y si se está usando.</p><div class="bc-tabla bc-tabla--redes"><table><thead><tr><th scope="col">Empresa</th>' +
      cols.map(function (r) { return '<th scope="col">' + U.esc(r[1]) + '</th>'; }).join('') + '</tr></thead><tbody>' + con.map(function (e) {
        return '<tr><th scope="row"><a href="' + hrefDe('empresa:' + e.empresa_id) + '" data-bcir="empresa:' + U.esc(e.empresa_id) + '">' + U.esc(e.nombre) + '</a></th>' + cols.map(function (c) {
          var r = e.redes.filter(function (x) { return x.red === c[0]; })[0];
          if (!r) return '<td><span class="bc-est">–</span></td>';
          var t = '<span class="bc-est bc-est--' + r.estado + '">' + U.esc(estadoRed(r)) + '</span>';
          return '<td>' + (r.url ? '<a href="' + U.esc(r.url) + '" target="_blank" rel="noopener" aria-label="' + U.esc(c[1] + ' de ' + e.nombre + ': ' + estadoRed(r)) + '">' + t + '</a>' : t) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></section>';
  }
  function tiene(m) { return !!(window.SigsoShell && SigsoShell.tieneModulo && SigsoShell.tieneModulo(m)); }
  function areas() {
    var E = window.SigsoBiblioEspacios, a = (E ? E.areas() : []).concat([['inicio', 'camara', 'Videos para enviar', 'Elige, comparte y deja registro'], ['queenvio', 'diana', '¿Qué envío?', 'Cuatro preguntas y te sugiere el video'], ['formacion', 'check', 'Mis videos', 'Los que ya viste y los que te faltan']]);
    var h = a.map(function (x) { return '<button type="button" class="bc-acc js-bb-ir" data-vista="' + x[0] + '"><i>' + U.ico(x[1], 20) + '</i><span><b>' + U.esc(x[2]) + '</b>' + U.esc(x[3]) + '</span></button>'; }).join('');
    if (tiene('podcast')) h += '<button type="button" class="bc-acc js-bc-modulo" data-m="podcast"><i>' + U.ico('megafono', 20) + '</i><span><b>Módulo Podcast</b>Para producirlo: invitados, grabación y testimonios</span></button>';
    if (tiene('credenciales')) h += '<button type="button" class="bc-acc js-bc-modulo" data-m="credenciales"><i>' + U.ico('llave', 20) + '</i><span><b>Claves</b>Las cuentas de cada empresa</span></button>';
    return '<section class="bc-bloque"><h2>¿Qué necesitas hacer?</h2><nav class="bc-accesos" aria-label="Áreas">' + h + '</nav></section>';
  }
  /** La otra entrada: por tipo de material, sin saber de qué empresa es. */
  function tipos() {
    if (!window.SigsoBiblioAdmin) return '';
    var c = cuenta(piezas());
    return '<section class="bc-bloque"><header class="bc-bloque__cab"><h2>Por tipo de material</h2><button type="button" class="sx2-enlace js-ba-todo">Ver todo el material' + U.ico('derecha', 14) + '</button></header><div class="bc-tipos">' + d_.secciones.filter(function (s) { return c[s[0]]; }).map(function (s) {
      return '<button type="button" class="js-ba-todo" data-s="' + s[0] + '"><i>' + U.ico(SEC[s[0]][0], 20) + '</i><b>' + U.esc(s[1]) + '</b><small>' + num(c[s[0]]) + '</small></button>'; }).join('') + '</div></section>';
  }
  function ultimos(lista, n) {
    return lista.filter(function (p) { return !p.x && p.f !== 'dia' && reciente(p) && (!d_.hoy || reciente(p) <= d_.hoy); }).sort(function (a, b) { return reciente(b).localeCompare(reciente(a)); })
      .filter(function (p, i, l) { return l.slice(0, i).filter(function (q) { return q.g === p.g && q.e === p.e; }).length < 2; }).slice(0, n);
  }
  /** Lo que más se abre (tres meses). Con pocos usos todavía no dice nada y no se muestra. */
  function masUsados(lista, n) { var l = lista.filter(function (p) { return p.u >= 3 && !p.x && !p.p; }).sort(function (a, b) { return b.u - a.u; }); return l.length < 4 ? [] : l.slice(0, n); }
  function cuerpoPortada() {
    if (busca_.trim()) return resultados();
    var l = empresas(), nuevos = ultimos(piezas(), 4), usados = masUsados(piezas(), 4);
    return (ctx_.avance ? ctx_.avance() : '') + (window.SigsoBiblioAdmin ? SigsoBiblioAdmin.aviso() : '') + areas() + d_.grupos.map(function (g) {
      var es = l.filter(function (e) { return e.grupo === g[0]; });
      return es.length ? '<section class="bc-bloque"><h2>' + U.esc(g[1]) + '</h2><div class="bc-emps">' + es.map(tarjetaEmpresa).join('') + '</div></section>' : '';
    }).join('') + tipos() + (usados.length ? '<section class="bc-bloque"><h2>Lo que más se usa</h2><div class="bc-rejilla" role="list">' + usados.map(function (p) { return tarjeta(p, true); }).join('') + '</div></section>' : '') + (nuevos.length ? '<section class="bc-bloque"><header class="bc-bloque__cab"><h2>Lo último que cambió</h2><button type="button" class="sx2-enlace js-bb-ir" data-vista="fechas">Ver todo por fecha' + U.ico('derecha', 14) + '</button></header>' + '<div class="bc-rejilla" role="list">' + nuevos.map(function (p) { return tarjeta(p, true); }).join('') + '</div></section>' : '') +
      '<details class="bc-plegado" data-k="mapa"' + (abiertos_.mapa ? ' open' : '') + '><summary>Ver cuánto material hay de cada empresa</summary>' + tablaMapa(l) + '</details>';
  }
  /** Todas las mascotas como foto de equipo: tres filas intercaladas, para que no se tape ninguna cara. Las que se agreguen después entran atrás. */
  var FILAS_EQUIPO = [['muni', 'emu', 'sigo', 'epi', 'admi'], ['toc', 'suma', 'hidri', 'cepa', 'kirko', 'remolina'], ['capi', 'vico', 'hompy', 'gestyn', 'renato']];
  function equipo() {
    var todas = (d_.mascotas || []).filter(function (m) { return m.imagen; }), puestas = [].concat.apply([], FILAS_EQUIPO);
    if (!todas.length) return '';
    var filas = FILAS_EQUIPO.map(function (ids) { return ids.map(mascota).filter(function (m) { return m && m.imagen; }); });
    filas[0] = filas[0].concat(todas.filter(function (m) { return puestas.indexOf(m.id) < 0; }));
    return '<a class="bc-equipo" href="' + hrefDe('mascotas') + '" data-bcir="mascotas" aria-label="Conoce a las ' + todas.length + ' mascotas">' + filas.map(function (l, n) {
      var borde = l.length > 5 ? 8.5 : 16.5;
      return l.map(function (m, i) { return '<img class="bc-equipo__' + n + ' es-' + U.esc(m.id) + '" src="' + U.esc(m.imagen) + '" alt="" referrerpolicy="no-referrer" style="left:' + (l.length < 2 ? 50 : borde + i * (100 - 2 * borde) / (l.length - 1)).toFixed(2) + '%" />'; }).join('');
    }).join('') + '</a>';
  }
  function portada() {
    var con = {}; piezas().forEach(function (p) { con[p.e] = 1; });
    return '<header class="bc-hero"><div class="bc-hero__txt"><h1>Todo lo que tenemos para mostrar, en un solo lugar</h1>' +
      '<p>' + plural(piezas().length, 'material', 'materiales') + ' de ' + plural(Object.keys(con).length, 'empresa', 'empresas') + '. Entra a una para conocerla, o busca lo que necesitas.</p>' +
      buscador('Busca un pendón, un logo, un video…') +
      '<div class="bc-hero__acc">' + (admin() ? U.boton({ texto: 'Agregar material', icono: 'nueva', clase: 'js-bc-nueva' }) + U.boton({ texto: 'Opciones', icono: 'ajustes', clase: 'js-bc-opciones' }) : U.boton({ texto: 'Pedir un material', icono: 'bombilla', clase: 'js-bc-pedir' })) +
      U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-bb-recargar' }) + '</div></div>' +
      equipo() + '</header>' +
      '<div id="bc-cuerpo" class="bc-cuerpo">' + cuerpoPortada() + '</div>';
  }

  // --- Empresa ------------------------------------------------------------------------------------
  function deEmpresa() { return piezas().filter(function (p) { return p.e === emp_ && (!rama_ || p.r === rama_); }); }
  function rutaDe(e, s, g) { return 'empresa:' + e.empresa_id + (s ? ':' + s : '') + (g ? ':' + g : ''); }
  /** Lo básico que cada empresa debería tener, y si lo tiene. */
  function basicos(e) {
    var c = cuenta(piezas().filter(function (p) { return p.e === e.empresa_id; })), cat = e.pres.catalogo.estado;
    var l = [['Logo para descargar', c.logos, 'otro', 'Logo'], ['Video de presentación', c.videos, 'video', 'Video de presentación'], ['Presentación', c.presentaciones, 'presentacion', 'Presentación'], ['Flyer', c.flyers, 'flyer', 'Flyer']];
    if (cat !== 'NO_APLICA') l.push(['Catálogo', cat === 'LISTO' || cat === 'GRUPO', 'catalogo', 'Catálogo']);
    return l.map(function (x) { return { nombre: x[0], ok: !!x[1], tipo: x[2], titulo: x[3] + ' de ' + e.nombre }; });
  }
  function avisoCatalogo(e) {
    var c = e.pres.catalogo, grupo = c.estado === 'GRUPO' ? empresa('homebusiness') : null, url = c.url || (grupo && grupo.pres.catalogo.url) || (function () { var p = piezas().filter(function (x) { return x.s === 'catalogos' && x.e === (grupo ? 'homebusiness' : e.empresa_id); })[0]; return p ? p.l : ''; })();
    return { estado: c.estado, texto: nombreDe(d_.estados_catalogo, c.estado), url: c.estado === 'LISTO' || c.estado === 'GRUPO' ? url : '' };
  }
  function presentacion(e, l) {
    var p = e.pres, m = mascotaDe(e), cat = avisoCatalogo(e);
    var dato = function (t, h) { return h ? '<div class="bc-dato"><h3>' + t + '</h3>' + h + '</div>' : ''; };
    return '<header class="bc-pres" style="' + vars(e) + '"><div class="bc-pres__banda">' + migas(e) +
        '<div class="bc-pres__fila"><div class="bc-pres__txt">' + logo(e, 'bc-logo--placa') + '<h1>' + U.esc(p.frase || e.nombre) + '</h1><p><b>' + U.esc(e.nombre) + '</b>' + U.esc((p.tipo ? ', ' + p.tipo.charAt(0).toLowerCase() + p.tipo.slice(1) : '') + '. ' + (p.relacion || '')) + '</p><div class="bc-pres__acc">' +
          (admin() ? U.boton({ texto: 'Agregar material', icono: 'nueva', clase: 'js-bc-nueva' }) + U.boton({ texto: 'Editar empresa', icono: 'editar', clase: 'js-bc-empresa' }) : U.boton({ texto: 'Pedir un material', icono: 'bombilla', clase: 'js-bc-pedir' })) +
          (tiene('credenciales') ? U.boton({ texto: 'Claves', icono: 'llave', clase: 'js-bc-modulo', datos: { m: 'credenciales', e: e.empresa_id } }) : '') + '</div></div>' +
        (m ? '<img class="bc-pres__mas bc-pres__mas--' + U.esc(m.id) + '" referrerpolicy="no-referrer" src="' + U.esc(m.imagen) + '" alt="' + U.esc(m.nombre + ', la mascota') + '" />' : l.length > 2 ? pila(l.filter(function (x) { return x.s !== 'logos'; })) : '') + '</div></div>' +
      '<div class="bc-pres__datos">' + dato('Qué hace', p.que_hace || e.descripcion ? '<p>' + U.esc(p.que_hace || e.descripcion) + '</p>' : '') + dato('Para quién', p.para_quien ? '<p>' + U.esc(p.para_quien) + '</p>' : '') +
        dato('Lo principal', p.puntos.length ? '<ul>' + p.puntos.map(function (x) { return '<li>' + U.ico('check', 14) + U.esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        dato('Dónde encontrarla', (e.redes.length ? '<div class="bc-pres__redes">' + e.redes.map(function (r) { return chipRed(r, true); }).join('') + '</div>' : '') +
          (cat.estado !== 'NO_APLICA' ? '<p class="bc-cat bc-cat--' + cat.estado + '">' + U.ico('libro', 16) + '<span>Catálogo: ' + (cat.url ? '<a href="' + U.esc(cat.url) + '" target="_blank" rel="noopener">' + U.esc(cat.texto.toLowerCase()) + '</a>' : U.esc(cat.texto.toLowerCase())) + '</span></p>' : '')) +
        dato('Colores', p.colores.length ? '<div class="bc-colores">' + p.colores.map(function (c) { return '<button type="button" class="js-bc-color" data-c="' + U.esc(c) + '" title="Copiar ' + U.esc(c) + '"><i style="background:' + U.esc(c) + '"></i>' + U.esc(c) + '</button>'; }).join('') + '</div>' : '') + '</div></header>';
  }
  function migas(e, s, g) {
    var paso = function (t, ruta) { return U.ico('derecha', 12) + (ruta ? '<a href="' + hrefDe(ruta) + '" data-bcir="' + U.esc(ruta) + '">' + U.esc(t) + '</a>' : '<span aria-current="page">' + U.esc(t) + '</span>'); };
    return '<nav class="bc-migas" aria-label="Ruta"><a href="' + hrefDe('centro') + '" data-bcir="centro">Biblioteca</a>' + paso(e.nombre, s ? rutaDe(e) : '') + (s ? paso(nombreDe(d_.secciones, s), g ? rutaDe(e, s) : '') : '') + (g ? paso(g.nombre) : '') + '</nav>';
  }
  function sinNada(e) {
    return U.card({ cuerpo: U.vacio({ icono: 'carpeta', titulo: rama_ ? 'Esta versión todavía no tiene material' : 'Todavía no hay material de ' + e.nombre,
      texto: admin() ? 'Agrega el link de un video, un flyer o una carpeta de Drive.' : 'Si necesitas algo de esta empresa, pídelo y Marketing lo verá.',
      accion: admin() ? U.boton({ texto: 'Agregar material', icono: 'nueva', variante: 'primario', clase: 'js-bc-nueva' }) : U.boton({ texto: 'Pedir un material', icono: 'bombilla', variante: 'primario', clase: 'js-bc-pedir' }) }) });
  }
  function resumenEmpresa(e, l) {
    var c = cuenta(l), con = d_.secciones.filter(function (s) { return c[s[0]]; }), b = basicos(e), falta = b.filter(function (x) { return !x.ok; });
    var nuevos = l.length > 8 ? ultimos(l, 4) : [], E = window.SigsoBiblioEspacios;
    return (e.empresa_id === 'vdc' && window.SigsoBiblioPodcast && con.length ? '<a class="bc-porcap" href="' + hrefDe('capitulos') + '" data-bcir="capitulos"><i>' + U.ico('megafono', 20) + '</i><span><b>Ver el material por capítulo</b>Episodio, reels, portada y textos de cada invitado, juntos.</span>' + U.ico('derecha', 16) + '</a>' : '') +
      (con.length ? '<section class="bc-bloque"><h2>Su material</h2><div class="bc-puertas">' + con.map(function (s) {
      var suyas = l.filter(function (p) { return p.s === s[0]; });
      return puerta({ e: e, ruta: rutaDe(e, s[0]), lista: suyas, titulo: s[1], sub: deQue(e, s[0]) });
    }).join('') + '</div></section>' : sinNada(e)) +
      (nuevos.length ? '<section class="bc-bloque"><h2>Lo último que cambió</h2><div class="bc-rejilla" role="list">' + nuevos.map(function (p) { return tarjeta(p); }).join('') + '</div></section>' : '') +
      (e.grupo !== 'interno' && falta.length && !rama_ ? '<section class="bc-bloque"><h2>Lo que le falta</h2><p class="bc-bloque__sub">Pídelo con tu idea y quedará anotado para hacerlo.</p><div class="bc-falta">' + b.map(function (x) {
        return x.ok ? '<span class="es-ok">' + U.ico('check', 15) + U.esc(x.nombre) + '</span>' : '<button type="button" class="js-bc-pedir" data-tipo="' + x.tipo + '" data-t="' + U.esc(x.titulo) + '">' + U.ico('nueva', 15) + U.esc(x.nombre) + '<small>Pedirlo</small></button>'; }).join('') + '</div></section>' : '') +
      (E ? E.equipoDe(e) : '');
  }
  function cuerpoEmpresa(e) {
    if (busca_.trim()) return resultados();
    var l = deEmpresa();
    if (!sec_) return resumenEmpresa(e, l);
    l = l.filter(function (p) { return p.s === sec_; });
    if (!l.length) return sinNada(e);
    var gs = porGrupo(l), g = gs.filter(function (x) { return x.id === gru_; })[0];
    if (gs.length === 1) g = gs[0];
    if (!g) return '<div class="bc-puertas">' + gs.map(function (x) { return puerta({ e: e, ruta: rutaDe(e, sec_, x.id), lista: x.lista, titulo: x.nombre, sub: deQue(e, sec_, x.nombre), cuenta: x.lista[0].f === 'dia' ? plural(x.lista.length, 'día', 'días') : '' }); }).join('') + '</div>';
    var llave = e.empresa_id + sec_ + g.id;
    if (g.lista[0].f === 'dia') return '<div class="bc-meses">' + porMes(g.lista, llave) + '</div>';
    return rejilla(ordenar(g.lista), llave + orden_);
  }
  function cabeceraSeccion(e) {
    var c = cuenta(deEmpresa()), gs = porGrupo(deEmpresa().filter(function (p) { return p.s === sec_; })), g = gs.filter(function (x) { return x.id === gru_; })[0];
    var solo = gs.length === 1 ? gs[0] : g;
    return '<header class="bc-sec" style="' + vars(e) + '"><div class="bc-sec__banda">' + migas(e, sec_, g) + '<div class="bc-sec__fila">' + logo(e, 'bc-logo--placa') +
        '<div><h1>' + U.esc(g ? g.nombre : nombreDe(d_.secciones, sec_)) + '</h1><p>' + U.esc(solo ? deQue(e, sec_, solo.nombre) : deQue(e, sec_)) + '</p></div>' +
        (admin() ? '<div class="bc-sec__acc">' + U.boton({ texto: 'Agregar material', icono: 'nueva', clase: 'js-bc-nueva' }) + '</div>' : '') + '</div></div>' +
      '<nav class="bc-tabs" aria-label="Secciones">' + d_.secciones.filter(function (s) { return c[s[0]]; }).map(function (s) {
        return '<a href="' + hrefDe(rutaDe(e, s[0])) + '" data-bcir="' + U.esc(rutaDe(e, s[0])) + '"' + (sec_ === s[0] ? ' aria-current="true"' : '') + '>' + U.esc(s[1]) + '<span>' + num(c[s[0]]) + '</span></a>'; }).join('') + '</nav>' + (window.SigsoBiblioAdmin ? SigsoBiblioAdmin.info(e, sec_, solo) : '') + '</header>';
  }
  function paginaEmpresa() {
    var e = empresa(emp_);
    if (!e) return U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: 'Esa empresa no está en la Biblioteca', accion: U.boton({ texto: 'Ir a la portada', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'centro' } }) }) });
    if (rama_ && !e.ramas.some(function (r) { return r.id === rama_; })) rama_ = '';
    if (sec_ && !nombreDe(d_.secciones, sec_)) sec_ = gru_ = '';
    var ramas = e.ramas.length ? '<div class="bc-ramas" role="group" aria-label="Versión">' + [{ id: '', nombre: 'Todas' }].concat(e.ramas).map(function (r) {
      return '<button type="button" class="js-bc-rama" data-v="' + U.esc(r.id) + '" aria-pressed="' + (rama_ === r.id) + '">' + U.esc(r.nombre) + '</button>'; }).join('') + '</div>' : '';
    var orden = sec_ ? '<label class="bc-orden"><span>Orden</span><select class="sx2-input js-bc-orden">' + ops([['', 'El de la carpeta'], ['nuevo', 'Lo más nuevo primero']], orden_) + '</select></label>' + (window.SigsoBiblioAdmin ? SigsoBiblioAdmin.botonElegir() : '') : '';
    return (sec_ ? cabeceraSeccion(e) : presentacion(e, deEmpresa())) +
      '<div class="bc-barra">' + buscador('Buscar en ' + e.nombre) + ramas + orden + '</div><div id="bc-cuerpo" class="bc-cuerpo">' + cuerpoEmpresa(e) + '</div>';
  }

  // --- Ver una pieza ------------------------------------------------------------------------------
  function idArchivo(l) { var m = /\/d\/([\w-]{10,})/.exec(l || ''); return m ? m[1] : ''; }
  function idCarpeta(l) { var m = /folders\/([\w-]{10,})/.exec(l || ''); return m ? m[1] : ''; }
  function marco(p) {
    var a = idArchivo(p.l), c = idCarpeta(p.l), src = '';
    if (p.p) return '<div class="bc-cerrada">' + U.ico('candado', 22) + '<p>En Drive está cerrada: por ahora solo abre con la cuenta de soporte. Para verla aquí, compártela como «Cualquier persona con el enlace: Lector».</p></div>';
    if (/^https:\/\/drive\.google\.com\//.test(p.l) && c) src = 'https://drive.google.com/embeddedfolderview?id=' + c + '#grid';
    else if (/^https:\/\/(drive|docs)\.google\.com\//.test(p.l) && a && p.f !== 'web' && p.f !== 'zip') src = p.l.replace(/\/(view|edit)?$/, '') + '/preview';
    return src ? '<div class="bc-marco' + (c ? ' bc-marco--carpeta' : '') + '"><iframe src="' + U.esc(src) + '" title="' + U.esc(p.t) + '" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe></div>' : '';
  }
  var vistos_ = {};
  function contarUso(p) { if (p.video || admin() || vistos_[p.id]) return; vistos_[p.id] = 1; ctx_.api('registrarUsoBiblioteca', { pieza_id: p.id }); }
  function abrir(p) {
    contarUso(p);
    var A = window.SigsoBiblioAdmin, ids = [].map.call(document.querySelectorAll('#biblioteca-v2 .bc [data-bc]'), function (x) { return x.getAttribute('data-bc'); }).filter(function (x, i, l) { return l.indexOf(x) === i && buscarPieza(x); }), pos = ids.indexOf(p.id);
    var salto = function (n, ico, t) { return ids[pos + n] ? U.boton({ soloIcono: true, icono: ico, titulo: t, clase: 'js-bcd-salto', datos: { id: ids[pos + n] } }) : ''; };
    var e = empresa(p.e) || {}, r = p.r ? (e.ramas || []).filter(function (x) { return x.id === p.r; })[0] : null;
    var dato = function (k, v) { return v ? '<dt>' + k + '</dt><dd>' + U.esc(v) + '</dd>' : ''; };
    var d = U.drawer({ titulo: p.t, subtitulo: '<span class="sx2-tenue">' + U.esc([e.nombre, nombreDe(d_.secciones, p.s), p.g].filter(Boolean).join(' · ')) + '</span>',
      cuerpo: '<div class="bc-ficha">' + marco(p) + '<p>' + U.esc(p.d || queEs(p.g || '', p.s)) + '</p>' + (p.x ? '<p>' + marcaEstado({ x: p.x }) + '</p>' : '') +
        '<dl class="bb-ficha">' + dato('Qué es', (FORMATO[p.f] || FORMATO.archivo)[0] + (p.n ? ' con ' + plural(p.n, 'archivo', 'archivos') : '')) + dato('Versión', r && r.nombre) +
        dato('Creado', fechaTexto(p.fc || p.fe)) + dato('Última modificación', fechaTexto(p.fm)) + dato('En la Biblioteca desde', fechaTexto(p.c)) + dato('Uso', p.u ? 'Se abrió ' + plural(p.u, 'vez', 'veces') + ' en los últimos tres meses' : '') +
        (admin() ? dato('Quién lo ve', nombreDe(d_.accesos, p.a) || 'Personas elegidas a mano') + dato('Viene de', p.or) : '') + '</dl>' + (window.SigsoBiblioEspacios ? SigsoBiblioEspacios.comentariosDe('pieza', p.id) : '') + '</div>',
      pie: (pos !== -1 ? salto(-1, 'izquierda', 'Anterior') + salto(1, 'derecha', 'Siguiente') : '') + (A ? U.boton({ soloIcono: true, icono: 'estrella', titulo: A.guardado(p.id) ? 'Quitar de tus guardados' : 'Guardar para después', clase: 'js-bcd-guardar' + (A.guardado(p.id) ? ' es-guardado' : '') }) : '') +
        (admin() ? U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar', clase: 'js-bcd-editar' }) + U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar de la Biblioteca', clase: 'js-bcd-quitar' }) : '') + '<span style="flex:1"></span>' + U.boton({ texto: 'Copiar link', icono: 'copiar', clase: 'js-bcd-copiar' }) + (A && !p.p ? U.boton({ texto: 'Enviar', icono: 'correo', clase: 'js-bcd-enviar' }) : '') +
        '<a class="sx2-boton sx2-boton--primario" href="' + U.esc(p.l) + '" target="_blank" rel="noopener">' + U.ico('enlace', 16) + (/google\.com/.test(p.l) ? 'Abrir en Drive' : 'Abrir') + '</a>' });
    d.el.classList.add('sx2-drawer--ancho');
    d.el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-bcd-copiar')) navigator.clipboard.writeText(p.l).then(function () { ctx_.aviso('Link copiado.'); }, function () { ctx_.aviso('No se pudo copiar el link.', 'error'); });
      else if (ev.target.closest('.js-bcd-enviar')) { d.cerrar(); A.enviar([p.id]); }
      else if (ev.target.closest('.js-bcd-editar')) { d.cerrar(); editar(p); }
      else if (ev.target.closest('.js-bcd-quitar')) A.quitar([p.id], p.t).then(function (si) { if (si) d.cerrar(); });
      else if (ev.target.closest('.js-bcd-guardar')) { var b = ev.target.closest('.js-bcd-guardar'); A.guardar(p.id).then(function (si) { b.classList.toggle('es-guardado', !!si); b.title = si ? 'Quitar de tus guardados' : 'Guardar para después'; b.setAttribute('aria-label', b.title); }); }
      else if (ev.target.closest('.js-bcd-salto')) abrir(buscarPieza(ev.target.closest('.js-bcd-salto').getAttribute('data-id')));
      else if (ev.target.closest('.js-bce-comentar')) { d.cerrar(); SigsoBiblioEspacios.comentar('pieza', p.id, p.t); }
    });
  }

  // --- Agregar y editar ------------------------------------------------------------------------------
  function ops(lista, v, vacio) {
    return (vacio !== undefined ? '<option value="">' + U.esc(vacio) + '</option>' : '') + lista.map(function (x) { return '<option value="' + U.esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + U.esc(x[1]) + '</option>'; }).join('');
  }
  /** El grupo en que estás parado: lo nuevo parte ahí. */
  function grupoAbierto() { var p = emp_ && sec_ && gru_ && d_.piezas.filter(function (x) { return x.e === emp_ && x.s === sec_ && x.g && slug(x.g) === gru_; })[0]; return p ? p.g : ''; }
  function ramasOps(id, v) { var e = empresa(id); return ops((e ? e.ramas : []).map(function (r) { return [r.id, r.nombre]; }), v, 'Todas'); }
  function editar(p, propuesto) {
    var nueva = !p; p = p || Object.assign({ e: emp_ || '', s: sec_ || '', r: rama_ || '', g: grupoAbierto() }, propuesto || {});
    var inp = function (n, v, x) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v || '') + '"' + (x || '') + ' />'; };
    U.formulario({
      titulo: nueva ? 'Agregar material' : 'Editar material', ancho: true, boton: nueva ? 'Agregar' : 'Guardar',
      campos: U.campo('Link', inp('link', p.l, ' required inputmode="url" placeholder="https://drive.google.com/…"'), 'De un archivo, una carpeta o una página. Aquí se guarda solo el link: el archivo sigue en Drive.') +
        U.campo('Nombre', inp('titulo', p.t, ' required maxlength="160" placeholder="Pendón feria laboral"')) +
        '<div class="pf-dos">' + U.campo('Empresa', '<select class="sx2-input js-bcf-emp" name="empresa_id" required>' + ops(d_.empresas.map(function (e) { return [e.empresa_id, e.nombre]; }), p.e, 'Elige…') + '</select>') +
          U.campo('Versión', '<select class="sx2-input js-bcf-rama" name="rama">' + ramasOps(p.e, p.r) + '</select>') + '</div>' +
        '<div class="pf-dos">' + U.campo('Sección', '<select class="sx2-input" name="seccion" required>' + ops(d_.secciones, p.s, 'Elige…') + '</select>') +
          U.campo('Grupo', inp('grupo', p.g, ' maxlength="80" list="bc-grupos" placeholder="Impresos"') + '<datalist id="bc-grupos"></datalist>', 'Junta materiales parecidos bajo un mismo título.') + '</div>' +
        '<div class="pf-dos">' + U.campo('Quién lo ve', '<select class="sx2-input" name="acceso">' + ops(d_.accesos, p.a, nueva ? 'Según la sección' : p.a ? undefined : 'Como está') + '</select>', nueva ? 'Las publicaciones quedan para Marketing; lo demás, para todo el personal.' : '') +
          U.campo('Estado', '<select class="sx2-input" name="estado">' + ops(d_.estados, p.x || 'VIGENTE') + '</select>') + '</div>' +
        '<div class="pf-dos">' + U.campo('Creado el', '<input class="sx2-input" type="date" name="creado_el" value="' + U.esc(p.fc || '') + '" />') + U.campo('Modificado el', '<input class="sx2-input" type="date" name="modificado_el" value="' + U.esc(p.fm || '') + '" />') + '</div>' +
        U.campo('De qué trata', '<textarea class="sx2-input" name="detalle" rows="2" maxlength="400">' + U.esc(p.d || '') + '</textarea>') +
        (nueva ? '' : '<label class="bc-check"><input type="checkbox" name="privado" value="true"' + (p.p ? ' checked' : '') + ' /> En Drive está cerrada (solo abre con la cuenta de soporte)</label>' +
          '<p><button type="button" class="sx2-enlace bc-retirar js-bcf-retirar">' + U.ico('basura', 14) + ' Quitar de la Biblioteca</button></p>'),
      aviso: nueva ? 'Material agregado.' : 'Cambios guardados.',
      alMontar: function (form, d) {
        var lista = function () {
          var id = form.empresa_id.value, g = {};
          d_.piezas.forEach(function (x) { if (x.e === id && x.g) g[x.g] = 1; });
          form.querySelector('#bc-grupos').innerHTML = Object.keys(g).map(function (k) { return '<option value="' + U.esc(k) + '"></option>'; }).join('');
        };
        lista();
        form.empresa_id.addEventListener('change', function () { form.rama.innerHTML = ramasOps(form.empresa_id.value, ''); lista(); });
        var q = form.querySelector('.js-bcf-retirar');
        if (q) q.addEventListener('click', function () {
          U.confirmar({ titulo: '¿Quitar «' + p.t + '» de la Biblioteca?', texto: 'Queda en la papelera por si la necesitas. El archivo en Drive no se borra.', boton: 'Quitar', peligro: true }).then(function (si) {
            if (!si) return;
            ctx_.api('retirarPiezaBiblioteca', { pieza_id: p.id }).then(function (r) {
              if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo quitar.', 'error'); return; }
              d.cerrar(); ctx_.aviso('Quitado de la Biblioteca.'); ctx_.recargar();
            });
          });
        });
      },
      enviar: function (datos, form) {
        if (!nueva) { datos.pieza_id = p.id; datos.privado = form.privado.checked; }
        return ctx_.api('guardarPiezaBiblioteca', datos);
      },
      listo: function () { ctx_.recargar(); }
    });
  }
  function editarEmpresa(e) {
    var nueva = !e; e = e || { ramas: [], redes: [], grupo: 'otras', pres: { puntos: [], mascotas: [], colores: [], catalogo: { estado: 'FALTA' } } };
    var p = e.pres;
    var area = function (n, v, filas, max, x) { return '<textarea class="sx2-input" name="' + n + '" rows="' + filas + '" maxlength="' + max + '"' + (x || '') + '>' + U.esc(v || '') + '</textarea>'; };
    var inp = function (n, v, x) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v || '') + '"' + (x || '') + ' />'; };
    U.formulario({
      titulo: nueva ? 'Agregar empresa' : 'Editar ' + e.nombre, ancho: true,
      campos: '<div class="pf-dos">' + U.campo('Nombre', inp('nombre', e.nombre, ' required maxlength="80"')) +
          U.campo('Dónde aparece', '<select class="sx2-input" name="grupo">' + ops(d_.grupos, e.grupo) + '</select>') + '</div>' +
        '<div class="pf-dos">' + U.campo('Logo', inp('logo', e.logo, ' placeholder="https://drive.google.com/…"'), 'Link de la imagen en Drive, abierta para quien tenga el enlace. Va sobre fondo blanco.') + U.campo('Color de la marca', '<input class="sx2-input bc-color" type="color" name="color" value="' + U.esc(color(e)) + '" />', 'Pinta su portada y sus tarjetas.') + '</div>' +
        '<fieldset class="bc-fredes"><legend>Su presentación</legend>' + '<div class="pf-dos">' + U.campo('Qué es', inp('p_tipo', p.tipo, ' maxlength="120" placeholder="Plataforma"')) + U.campo('Frase', inp('p_frase', p.frase, ' maxlength="120"')) + '</div>' +
          U.campo('Qué hace', area('p_que_hace', p.que_hace, 3, 600)) + U.campo('Para quién es', area('p_para_quien', p.para_quien, 2, 600)) + U.campo('Lo principal', area('p_puntos', p.puntos.join('\n'), 4, 1300), 'Una idea por línea.') +
          U.campo('Cómo se relaciona con las demás', area('p_relacion', p.relacion, 2, 600)) +
          '<div class="pf-dos">' + U.campo('Catálogo', '<select class="sx2-input" name="p_cat">' + ops(d_.estados_catalogo, p.catalogo.estado) + '</select>') + U.campo('Link del catálogo', inp('p_cat_url', p.catalogo.url, ' inputmode="url" placeholder="https://…"')) + '</div>' +
          '<div class="pf-dos">' + U.campo('Mascota', '<select class="sx2-input" name="p_mascota">' + ops((d_.mascotas || []).map(function (m) { return [m.id, m.nombre]; }), p.mascotas[0], 'Ninguna') + '</select>') + U.campo('Colores', inp('p_colores', p.colores.join(' '), ' placeholder="#013c2d #e9f3ee"')) + '</div></fieldset>' +
        U.campo('Descripción corta', area('descripcion', e.descripcion, 2, 300)) +
        U.campo('Versiones o ramas', area('ramas', e.ramas.map(function (r) { return r.nombre; }).join('\n'), 3, 600, ' placeholder="Constructoras&#10;Agrícola"'), 'Una por línea. Déjalo vacío si hay una sola.') +
        '<fieldset class="bc-fredes"><legend>Redes sociales y página</legend>' + d_.redes.map(function (r) {
          var x = e.redes.filter(function (y) { return y.red === r[0]; })[0] || {};
          return '<div class="bc-fred" data-red="' + r[0] + '"><span>' + icoRed(r[0], 18) + U.esc(r[1]) + '</span><select class="sx2-input" aria-label="Estado de ' + U.esc(r[1]) + '">' + ops(d_.estados_red, x.estado, 'Sin dato') + '</select>' +
            '<input class="sx2-input" inputmode="url" placeholder="https://…" aria-label="Link de ' + U.esc(r[1]) + '" value="' + U.esc(x.url || '') + '" /></div>'; }).join('') + '</fieldset>' +
        (nueva || e.marca_video ? '' : '<p><button type="button" class="sx2-enlace bc-retirar js-bcf-qemp">' + U.ico('basura', 14) + ' Quitar esta empresa</button></p>'),
      alMontar: function (form, d) { var q = form.querySelector('.js-bcf-qemp'); if (q) q.addEventListener('click', function () { SigsoBiblioAdmin.quitarEmpresa(e).then(function (si) { if (si) d.cerrar(); }); }); },
      aviso: 'Empresa guardada.',
      enviar: function (v, form) {
        var datos = { nombre: v.nombre, grupo: v.grupo, logo: v.logo, color: v.color, descripcion: v.descripcion, ramas: v.ramas, presentacion: { tipo: v.p_tipo, frase: v.p_frase, que_hace: v.p_que_hace, para_quien: v.p_para_quien, puntos: v.p_puntos, relacion: v.p_relacion,
          colores: v.p_colores, mascotas: v.p_mascota ? [v.p_mascota] : [], catalogo: { estado: v.p_cat, url: v.p_cat_url } } };
        if (!nueva) datos.empresa_id = e.empresa_id;
        datos.redes = [].map.call(form.querySelectorAll('[data-red]'), function (f) { return { red: f.getAttribute('data-red'), estado: f.querySelector('select').value, url: f.querySelector('input').value.trim() }; }).filter(function (r) { return r.estado; });
        return ctx_.api('guardarEmpresaBiblioteca', datos);
      },
      listo: function (r) { if (nueva && r.data) ctx_.ir('empresa:' + r.data.empresa_id); ctx_.recargar(); }
    });
  }
  function importar() {
    var i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.addEventListener('change', function () {
      var f = i.files[0]; if (!f) return;
      f.text().then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { j = null; }
        var lista = (Array.isArray(j) ? j : j && j.piezas) || [], gente = (j && j.contactos) || [];
        if (!Array.isArray(lista) || !Array.isArray(gente) || !(lista.length + gente.length)) { ctx_.aviso('Ese archivo no trae una lista de materiales.', 'error'); return; }
        var que = [lista.length ? plural(lista.length, 'material', 'materiales') : '', gente.length ? plural(gente.length, 'contacto', 'contactos') : ''].filter(Boolean).join(' y ');
        U.confirmar({ titulo: '¿Cargar ' + que + '?', texto: 'Lo que ya editaron a mano se respeta y nada se duplica.', boton: 'Cargar' }).then(function (si) {
          if (!si) return;
          var nada = Promise.resolve({ ok: true, data: { nuevas: 0, nuevos: 0, actualizadas: 0, con_error: 0, errores: [] } });
          Promise.all([lista.length ? ctx_.api('importarPiezasBiblioteca', { piezas: lista }) : nada, gente.length ? ctx_.api('importarContactosBiblioteca', { contactos: gente }) : nada]).then(function (r) {
            var malo = r.filter(function (x) { return !x || !x.ok; })[0];
            if (r.some(function (x) { return !x || !x.ok; })) ctx_.aviso((malo && malo.message) || 'No se pudo cargar todo.', 'error');
            else {
              var a = r[0].data, b = r[1].data, err = a.errores.concat(b.errores);
              ctx_.aviso(plural(a.nuevas, 'material nuevo', 'materiales nuevos') + ', ' + plural(a.actualizadas, 'actualizado', 'actualizados') + (gente.length ? ', ' + plural(b.nuevos, 'contacto nuevo', 'contactos nuevos') : '') + (err.length ? '. Con error: ' + (a.con_error + b.con_error) + ' (' + err[0].titulo + ': ' + err[0].motivo + ')' : '') + '.', err.length ? 'error' : 'exito');
            }
            ctx_.recargar();
          });
        });
      });
    });
    i.click();
  }
  function opciones() {
    var d = U.drawer({ titulo: 'Opciones de la Biblioteca', cuerpo: '<div class="bc-opciones">' + U.boton({ texto: 'Agregar una empresa', icono: 'empresa', clase: 'js-bco-emp' }) + U.boton({ texto: 'Cargar materiales desde un archivo', icono: 'subir', clase: 'js-bco-imp' }) +
      U.boton({ texto: 'Quién revisa y quién ve qué', icono: 'candado', clase: 'js-bco-per' }) + U.boton({ texto: 'Lo que falta completar', icono: 'tareas', clase: 'js-bco-ir', datos: { v: 'completar' } }) + U.boton({ texto: 'Papelera', icono: 'basura', clase: 'js-bco-ir', datos: { v: 'papelera' } }) +
      '<p class="sx2-tenue">Las redes y versiones de cada empresa se cambian en su página, con «Editar empresa».</p></div>' });
    d.el.addEventListener('click', function (ev) {
      var ir = ev.target.closest('.js-bco-ir'); if (ir) { d.cerrar(); ctx_.ir(ir.getAttribute('data-v')); return; }
      if (ev.target.closest('.js-bco-emp')) { d.cerrar(); editarEmpresa(null); } else if (ev.target.closest('.js-bco-imp')) { d.cerrar(); importar(); } else if (ev.target.closest('.js-bco-per')) { d.cerrar(); SigsoBiblioEspacios.permisos(); }
    });
  }

  // --- Eventos -------------------------------------------------------------------------------------------
  function repintarCuerpo() {
    var c = document.getElementById('bc-cuerpo'); if (!c) return;
    c.innerHTML = emp_ ? cuerpoEmpresa(empresa(emp_)) : cuerpoPortada();
  }
  function copiar(t, aviso) { navigator.clipboard.writeText(t).then(function () { ctx_.aviso(aviso); }, function () { ctx_.aviso('No se pudo copiar.', 'error'); }); }
  function buscarPieza(id) { return d_.piezas.filter(function (p) { return p.id === id; })[0]; }
  function click(ev) {
    if (!d_ || d_.error) return false;
    var t = ev.target, x;
    if (window.SigsoBiblioAdmin && SigsoBiblioAdmin.click(ev)) return true;
    if ((x = t.closest('[data-bcir]'))) { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return true; ev.preventDefault(); ctx_.ir(x.getAttribute('data-bcir')); return true; }
    if ((x = t.closest('.js-bc-abrir'))) { var p = buscarPieza(x.closest('[data-bc]').getAttribute('data-bc')); if (p) abrir(p); return true; }
    if ((x = t.closest('.js-bc-mas'))) { abiertos_[x.getAttribute('data-k')] = Number(x.getAttribute('data-n')); if (document.getElementById('bc-cuerpo')) repintarCuerpo(); else ctx_.pintar(); return true; }
    if ((x = t.closest('.js-bc-color'))) { copiar(x.getAttribute('data-c'), 'Color ' + x.getAttribute('data-c') + ' copiado.'); return true; }
    if ((x = t.closest('.js-bc-pedir'))) { SigsoBiblioEspacios.idea({ empresa_id: x.getAttribute('data-emp') || emp_, tipo: x.getAttribute('data-tipo') || '', titulo: x.getAttribute('data-t') || '' }); return true; }
    if ((x = t.closest('.js-bc-rama'))) { rama_ = x.getAttribute('data-v'); ctx_.pintar(); return true; }
    if ((x = t.closest('.js-bc-modulo'))) { if (x.getAttribute('data-e') && window.SigsoCredenciales) SigsoCredenciales.elegirEmpresa(x.getAttribute('data-e')); if (window.SigsoShell) SigsoShell.irAModulo(x.getAttribute('data-m')); return true; }
    if (window.SigsoBiblioEspacios && SigsoBiblioEspacios.click(ev)) return true;
    if ((x = t.closest('.js-cap-nueva'))) { editar(null, { e: 'vdc', s: 'publicaciones', r: '', g: x.getAttribute('data-g') || '' }); return true; }
    if (window.SigsoBiblioPodcast && SigsoBiblioPodcast.click(t)) return true;
    if (t.closest('.js-bc-nueva')) { editar(null); return true; }
    if (t.closest('.js-bc-empresa')) { editarEmpresa(empresa(emp_)); return true; }
    if (t.closest('.js-bc-opciones')) { opciones(); return true; }
    return false;
  }
  function entrada(ev) {
    if (!ev.target.matches) return false;
    if (window.SigsoBiblioAdmin && SigsoBiblioAdmin.entrada(ev)) return true;
    if (!ev.target.matches('.js-bc-busca')) return !!(window.SigsoBiblioEspacios && SigsoBiblioEspacios.entrada(ev));
    busca_ = ev.target.value; delete abiertos_.busca;
    clearTimeout(espera_); espera_ = setTimeout(repintarCuerpo, 160);
    return true;
  }
  // Cambiaron los módulos de la cuenta: los accesos a Podcast y Claves se dibujan de nuevo.
  document.addEventListener('sigso:cuenta-cambio', function () { if (d_ && !d_.error && document.querySelector('#biblioteca-v2 .bc')) ctx_.pintar(); });
  document.addEventListener('change', function (ev) {
    if (!ev.target.matches || !ev.target.closest('#biblioteca-v2 .bc')) return;
    if (ev.target.matches('.js-bc-orden')) { orden_ = ev.target.value; repintarCuerpo(); } else if (!(window.SigsoBiblioAdmin && SigsoBiblioAdmin.cambio(ev)) && window.SigsoBiblioEspacios) SigsoBiblioEspacios.cambio(ev);
  });
  // Una miniatura que Drive no entrega o que sale en negro deja ver la portada dibujada.
  function esMini(ev) { return ev.target && ev.target.classList && ev.target.classList.contains('js-bc-img'); }
  document.addEventListener('error', function (ev) { if (esMini(ev)) ev.target.remove(); }, true);
  document.addEventListener('load', function (ev) {
    if (!esMini(ev)) return;
    // Lo vertical (reels, historias) se muestra entero, de pie sobre el color de la marca.
    if (ev.target.naturalHeight > ev.target.naturalWidth * 1.25) ev.target.classList.add('alta');
    if (!ev.target.hasAttribute('data-medir')) return;
    var i = ev.target, u = i.getAttribute('src');
    if (sirve_[u] === undefined) { try { sirve_[u] = varia(i) >= 22; } catch (e) { sirve_[u] = false; } }
    if (sirve_[u]) i.classList.add('ok'); else i.remove();
  }, true);
  document.addEventListener('toggle', function (ev) { var k = ev.target.getAttribute && ev.target.getAttribute('data-k'); if (k && ev.target.closest('.bc')) abiertos_[k] = ev.target.open; }, true);

  window.SigsoBiblioCentro = {
    conectar: function (c) { ctx_ = c; },
    recibir: function (d) { d_ = d; },
    datos: function () { return d_; },
    // «gde», «gde:flyers» o «gde:flyers:impresos» (lo que sigue a «empresa:» en la ruta).
    enfocar: function (ruta) {
      var x = String(ruta || '').split(':');
      if (x[0] !== emp_) rama_ = '';
      if (x.join(':') !== this.ruta()) { busca_ = ''; window.scrollTo(0, 0); }
      emp_ = x[0] || ''; sec_ = x[1] || ''; gru_ = x[2] || '';
    },
    ruta: function () { return emp_ + (sec_ ? ':' + sec_ : '') + (sec_ && gru_ ? ':' + gru_ : ''); },
    empresas: function () { return d_ && !d_.error ? empresas().map(function (e) { return [e.empresa_id, e.nombre]; }) : []; },
    html: function (v) {
      if (!d_) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (d_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar el material', texto: d_.error, accion: U.boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-bb-recargar' }) }) });
      var A = window.SigsoBiblioAdmin; if (A) A.entrar(v + '|' + this.ruta());
      return '<div class="bc' + (A && A.eligiendo() ? ' es-eligiendo' : '') + '">' + (v === 'empresa' ? paginaEmpresa() : v === 'centro' ? portada() : SigsoBiblioEspacios.html(v)) + (A ? A.barra() : '') + '</div>';
    },
    click: click, entrada: entrada,
    abrir: function (id) { var p = buscarPieza(id); if (p) abrir(p); else ctx_.aviso('Ese material ya no está en la Biblioteca.', 'error'); },
    editar: editar, editarEmpresa: editarEmpresa, lista: function () { return emp_ && sec_ ? deEmpresa().filter(function (p) { return p.s === sec_ && !p.video && (!gru_ || slug(p.g || 'Otros') === gru_); }) : []; },
    util: { infoDe: infoDe, slug: slug, rejilla: rejilla, coincide: coincide, reciente: reciente, mascota: mascota, buscarPieza: buscarPieza, ctx: function () { return ctx_; }, d: function () { return d_; }, piezas: piezas, empresas: empresas, empresa: empresa, cuenta: cuenta, nombreDe: nombreDe, normal: normal, num: num, plural: plural, admin: admin, ops: ops, hrefDe: hrefDe,
      vars: vars, logo: logo, puerta: puerta, caratula: caratula, tarjeta: tarjeta, porGrupo: porGrupo, queEs: queEs, avisoCatalogo: avisoCatalogo, tablaRedes: tablaRedes, icoRed: icoRed, fechaTexto: fechaTexto, iso: iso, MESES: MESES, copiar: copiar, FORMATO: FORMATO }
  };
})();
