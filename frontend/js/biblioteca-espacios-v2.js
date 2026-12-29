/**
 * biblioteca-espacios-v2.js — las áreas de la Biblioteca que miran a todas las empresas (27-12-2026):
 *
 *   comercial    catálogos (y los que faltan), presentaciones, brochures y flyers para vender
 *   marketing    calendario y tablero de publicaciones por red, redes de cada empresa y material
 *   mascotas     El personaje de cada empresa, con sus stickers
 *   ideas        lo que falta: cualquiera lo pide, los demás lo apoyan y quien revisa responde
 *   opiniones    los comentarios que la gente deja en el material
 *   contactos    personas por empresa, con su cargo, su correo y su credencial
 *   fechas       todo el material por año y mes
 *
 * Datos: getEspaciosBiblioteca (backend/logica/bibliotecaEspacios.js). El servidor decide qué ve cada
 * cuenta: lo que no le corresponde no llega. Las piezas de pantalla son las de biblioteca-centro-v2.js.
 */
(function () {
  'use strict';

  var U = UIv2, K = SigsoBiblioCentro.util;
  var e_ = null, pidiendo_ = null;
  var f_ = { emp: '', red: '', tab: 'calendario', mes: '', estIdea: '', estCom: 'NUEVO', busca: '', falta: '', modo: 'credenciales', fecha: 'fm' };
  var DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

  function api(a, d) { return K.ctx().api(a, d); }
  function aviso(t, tipo) { K.ctx().aviso(t, tipo); }
  function pintar() { K.ctx().pintar(); }
  function puede(k) { return !!(e_ && e_.puede && e_.puede[k]); }
  function lista(k) { return (e_ && e_.listas && e_.listas[k]) || []; }
  function nom(k, id) { return K.nombreDe(lista(k), id); }
  function nomEmp(id) { var e = K.empresa(id); return e ? e.nombre : ''; }
  function boton(o) { return U.boton(o); }
  /** Una sola consulta a la vez: quien llega mientras viene en camino espera la misma. (Devolver una
   *  promesa ya resuelta hacía que html() y pintar() se llamaran sin fin y congelaran la página.) */
  function cargar() {
    if (pidiendo_) return pidiendo_;
    pidiendo_ = api('getEspaciosBiblioteca', {}).then(function (r) { e_ = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' }; },
      function () { e_ = { error: 'No se pudo conectar.' }; })
      .then(function () { pidiendo_ = null; if (K.ctx().menu) K.ctx().menu(); });
    return pidiendo_;
  }
  function recargar() { return cargar().then(pintar); }
  /** Guarda y, si salió bien, vuelve a leer. */
  function hacer(accion, datos, texto) {
    return api(accion, datos).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; }
      if (texto) aviso(texto);
      return recargar().then(function () { return r; });
    });
  }

  // --- Piezas comunes ---------------------------------------------------------------------------
  function cabecera(t, sub, acc, area) {
    var A = window.SigsoBiblioAdmin; if (area && K.infoDe(['area:' + area]).de_que) sub = K.infoDe(['area:' + area]).de_que;
    return '<header class="bc-area"><div><nav class="bc-migas" aria-label="Ruta"><a href="' + K.hrefDe('centro') + '" data-bcir="centro">Biblioteca</a>' + U.ico('derecha', 12) + '<span aria-current="page">' + U.esc(t) + '</span></nav><h1>' + U.esc(t) + '</h1><p>' + U.esc(sub) + '</p></div>' +
      (acc ? '<div class="bc-area__acc">' + acc + '</div>' : '') + '</header>' + (area && A ? A.infoArea(area, t) : '');
  }
  function filtroEmpresa(ids) {
    var l = K.empresas().filter(function (e) { return !ids || ids.indexOf(e.empresa_id) !== -1; });
    if (l.length < 2) return '';
    return '<select class="sx2-input js-be-f" data-f="emp" aria-label="Empresa">' + K.ops(l.map(function (e) { return [e.empresa_id, e.nombre]; }), f_.emp, 'Todas las empresas') + '</select>';
  }
  function pestanas(campo, ops, act) {
    return '<div class="bc-ramas" role="group">' + ops.map(function (o) { return '<button type="button" class="js-be-op" data-f="' + campo + '" data-v="' + U.esc(o[0]) + '" aria-pressed="' + (act === o[0]) + '">' + U.esc(o[1]) + (o[2] !== undefined ? ' <small>' + K.num(o[2]) + '</small>' : '') + '</button>'; }).join('') + '</div>';
  }
  function vacio(ico, t, x, acc) { return U.card({ cuerpo: U.vacio({ icono: ico, titulo: t, texto: x, accion: acc || '' }) }); }
  function etiquetaEmp(id) { var e = K.empresa(id); return e ? '<span class="bc-et" style="' + K.vars(e) + '"><i></i>' + U.esc(e.nombre) + '</span>' : ''; }
  function cuando(iso) { return K.fechaTexto(String(iso || '').slice(0, 10), true); }
  function hoy() { return K.d().hoy || new Date().toISOString().slice(0, 10); }
  function conSeccion(sec, solo) {
    return K.empresas().filter(function (e) { return !f_.emp || e.empresa_id === f_.emp; }).map(function (e) {
      return { e: e, l: K.piezas().filter(function (p) { return p.e === e.empresa_id && p.s === sec && (!solo || solo(p)); }) };
    }).filter(function (x) { return x.l.length; });
  }
  function puertas(titulo, sub, sec, texto) {
    var l = conSeccion(sec);
    return l.length ? '<section class="bc-bloque"><h2>' + U.esc(titulo) + '</h2><p class="bc-bloque__sub">' + U.esc(sub) + '</p><div class="bc-puertas">' + l.map(function (x) {
      return K.puerta({ e: x.e, ruta: 'empresa:' + x.e.empresa_id + ':' + sec, lista: x.l, titulo: x.e.nombre, sub: K.porGrupo(x.l).slice(0, 3).map(function (g) { return g.nombre; }).join(', ') || texto }); }).join('') + '</div></section>' : '';
  }

  // --- Comercial ------------------------------------------------------------------------------------
  function catalogos() {
    var l = K.empresas().filter(function (e) { return e.pres.catalogo.estado !== 'NO_APLICA' && (!f_.emp || e.empresa_id === f_.emp); });
    var orden = { LISTO: 0, GRUPO: 1, CONSTRUCCION: 2, FALTA: 3 };
    l.sort(function (a, b) { return orden[a.pres.catalogo.estado] - orden[b.pres.catalogo.estado]; });
    return '<section class="bc-bloque"><h2>Catálogos</h2><p class="bc-bloque__sub">Los servicios de cada empresa, uno por uno. Los que faltan quedan a la vista para construirlos.</p><div class="bc-cats">' + l.map(function (e) {
      var c = K.avisoCatalogo(e), falta = c.estado === 'FALTA' || c.estado === 'CONSTRUCCION';
      var dentro = '<span class="bc-lomo" style="' + K.vars(e) + '"><b>' + U.esc(e.nombre) + '</b><small>Catálogo</small></span><span class="bc-catc__txt"><b>' + U.esc(e.nombre) + '</b><span>' + U.esc(c.texto) + '</span>';
      if (c.url) return '<a class="bc-catc" href="' + U.esc(c.url) + '" target="_blank" rel="noopener">' + dentro + '<small>Abrir ' + U.ico('enlace', 13) + '</small></span></a>';
      return falta ? '<button type="button" class="bc-catc bc-catc--falta js-bc-pedir" data-tipo="catalogo" data-t="' + U.esc('Catálogo de ' + e.nombre) + '" data-emp="' + U.esc(e.empresa_id) + '">' + dentro + '<small>Decir qué debería traer</small></span></button>'
        : '<span class="bc-catc">' + dentro + '<small>Falta cargar su link</small></span></span>';
    }).join('') + '</div></section>';
  }
  function comercial() {
    return cabecera('Comercial', 'Lo que necesitas para presentar, cotizar y vender, de todas las empresas.', boton({ texto: '¿Qué envío?', icono: 'diana', clase: 'js-bb-ir', datos: { vista: 'queenvio' } }) + boton({ texto: 'Pedir un material', icono: 'bombilla', variante: 'primario', clase: 'js-bc-pedir' }), 'comercial') +
      '<div class="bc-filtros">' + filtroEmpresa() + '</div>' + catalogos() + puertas('Presentaciones y brochures', 'Para la reunión y para dejarle algo al cliente.', 'presentaciones') +
      puertas('Videos', 'Para mostrar qué hace cada una. Se envían desde aquí mismo.', 'videos') + puertas('Flyers e impresos', 'Para mandar por WhatsApp o llevar a imprenta.', 'flyers');
  }

  // --- Marketing --------------------------------------------------------------------------------------
  function pubs() { return (e_.publicaciones || []).filter(function (p) { return (!f_.emp || p.empresa_id === f_.emp) && (!f_.red || p.redes.indexOf(f_.red) !== -1); }); }
  function redesDe(p, t) { return '<span class="bc-redes">' + p.redes.map(function (r) { return '<span title="' + U.esc(nom('redes', r)) + '">' + K.icoRed(r, t || 13) + '</span>'; }).join('') + '</span>'; }
  function chipPub(p) {
    return '<button type="button" class="bc-pub bc-pub--' + p.estado + ' js-be-pub" data-id="' + U.esc(p.id) + '" style="' + K.vars(K.empresa(p.empresa_id)) + '" title="' + U.esc(nomEmp(p.empresa_id) + ' · ' + p.titulo + ' · ' + nom('estado_pub', p.estado)) + '"><b>' + (p.hora ? U.esc(p.hora) + ' ' : '') + U.esc(p.titulo) + '</b>' + redesDe(p, 12) + '</button>';
  }
  function moverMes(m, n) { var a = Number(m.slice(0, 4)), b = Number(m.slice(5)) - 1 + n; var d = new Date(Date.UTC(a, b, 1)); return d.toISOString().slice(0, 7); }
  function calendario() {
    var m = f_.mes || hoy().slice(0, 7), a = Number(m.slice(0, 4)), me = Number(m.slice(5)) - 1;
    var primero = (new Date(Date.UTC(a, me, 1)).getUTCDay() + 6) % 7, dias = new Date(Date.UTC(a, me + 1, 0)).getUTCDate();
    var l = pubs(), por = {}, sin = l.filter(function (p) { return !p.fecha; }), delMes = 0;
    l.forEach(function (p) { if (p.fecha.slice(0, 7) === m) { (por[Number(p.fecha.slice(8))] = por[Number(p.fecha.slice(8))] || []).push(p); delMes++; } });
    var h = ''; for (var i = 0; i < primero; i++) h += '<div class="bc-cal__v"></div>';
    for (var d = 1; d <= dias; d++) {
      var iso = m + '-' + (d < 10 ? '0' : '') + d;
      h += '<div class="bc-cal__d' + (iso === hoy() ? ' es-hoy' : '') + (por[d] ? '' : ' es-vacio') + '"><span class="bc-cal__n"><b>' + d + '</b><i>' + DIAS[(primero + d - 1) % 7] + '</i>' + (puede('publica') ? '<button type="button" class="js-be-nuevapub" data-f="' + iso + '" aria-label="Agregar publicación el ' + d + '">' + U.ico('nueva', 13) + '</button>' : '') + '</span>' + (por[d] || []).map(chipPub).join('') + '</div>';
    }
    return '<div class="bc-cal"><header class="bc-cal__cab">' + boton({ soloIcono: true, icono: 'izquierda', titulo: 'Mes anterior', clase: 'js-be-mes', datos: { n: -1 } }) + '<h2>' + K.MESES[me] + ' ' + a + '</h2>' + boton({ soloIcono: true, icono: 'derecha', titulo: 'Mes siguiente', clase: 'js-be-mes', datos: { n: 1 } }) +
      '<span>' + (delMes ? K.plural(delMes, 'publicación', 'publicaciones') : 'Nada anotado este mes') + '</span></header><div class="bc-cal__sem" aria-hidden="true">' + DIAS.map(function (x) { return '<span>' + x.slice(0, 3) + '</span>'; }).join('') + '</div><div class="bc-cal__g">' + h + '</div></div>' +
      (sin.length ? '<section class="bc-bloque"><h2>Sin fecha todavía</h2><div class="bc-sinfecha">' + sin.map(chipPub).join('') + '</div></section>' : '');
  }
  function tablero() {
    var l = pubs(), est = lista('estado_pub');
    return '<div class="bc-tablero">' + est.map(function (s, i) {
      var suyas = l.filter(function (p) { return p.estado === s[0]; }); if (s[0] === 'PUBLICADA') suyas = suyas.slice().reverse().slice(0, 20);
      return '<section><h2>' + U.esc(s[1]) + '<small>' + l.filter(function (p) { return p.estado === s[0]; }).length + '</small></h2>' + suyas.map(function (p) {
        return '<article class="bc-tarj" style="' + K.vars(K.empresa(p.empresa_id)) + '"><button type="button" class="js-be-pub" data-id="' + U.esc(p.id) + '"><b>' + U.esc(p.titulo) + '</b><span>' + U.esc(nomEmp(p.empresa_id) + ' · ' + nom('formato', p.formato)) + '</span><span>' + (p.fecha ? U.esc(cuando(p.fecha) + (p.hora ? ', ' + p.hora : '')) : 'Sin fecha') + '</span></button>' +
          '<footer>' + redesDe(p, 15) + (puede('publica') && est[i + 1] ? '<button type="button" class="sx2-enlace js-be-pasar" data-id="' + U.esc(p.id) + '" data-v="' + est[i + 1][0] + '">Pasar a ' + U.esc(est[i + 1][1].toLowerCase()) + '</button>' : '') + '</footer></article>';
      }).join('') + (suyas.length ? '' : '<p>Nada aquí.</p>') + '</section>';
    }).join('') + '</div>';
  }
  /** Las publicaciones que comparten campaña, con cuánto llevan y qué sigue. */
  function campanas() {
    var por = {}, orden = []; pubs().forEach(function (p) { if (!p.campana) return; var k = K.normal(p.campana); if (!por[k]) { por[k] = { n: p.campana, l: [] }; orden.push(k); } por[k].l.push(p); });
    if (!orden.length) return vacio('bandera', 'Todavía no hay campañas', 'Escribe el mismo nombre de campaña en varias publicaciones y aquí las verás juntas, con su avance.', puede('publica') ? boton({ texto: 'Nueva publicación', icono: 'nueva', variante: 'primario', clase: 'js-be-nuevapub' }) : '');
    return '<div class="bc-camps">' + orden.map(function (k) {
      var l = por[k].l, ya = l.filter(function (p) { return p.estado === 'PUBLICADA'; }).length, sig = l.filter(function (p) { return p.estado !== 'PUBLICADA' && p.fecha >= hoy(); })[0], fs = l.map(function (p) { return p.fecha; }).filter(Boolean).sort();
      return '<section class="bc-camp"><header><div><h2>' + U.esc(por[k].n) + '</h2><p>' + (fs.length ? U.esc(cuando(fs[0]) + (fs.length > 1 ? ' al ' + cuando(fs[fs.length - 1]) : '')) : 'Sin fechas') + '</p></div><span><b>' + ya + ' de ' + l.length + '</b> publicadas</span></header>' + U.barra(ya / l.length * 100, 'ok') +
        '<p>' + (sig ? 'Sigue: ' + U.esc(sig.titulo) + ', ' + U.esc(cuando(sig.fecha)) : ya === l.length ? 'Terminada.' : 'Lo que falta no tiene fecha o ya se pasó.') + '</p><div class="bc-sinfecha">' + l.map(chipPub).join('') + '</div></section>'; }).join('') + '</div>';
  }
  function marketing() {
    var cab = function (acc) { return cabecera('Marketing', 'Qué se publica, dónde y cuándo, y todo el material para hacerlo.', acc, 'marketing'); };
    if (!puede('publicaciones')) return cab('') + vacio('candado', 'Este espacio es de Marketing', 'Si lo necesitas, pídele acceso a quien administra la Biblioteca.');
    var tabs = pestanas('tab', [['calendario', 'Calendario'], ['tablero', 'Tablero'], ['campanas', 'Campañas'], ['redes', 'Redes'], ['material', 'Material']], f_.tab);
    var filtros = f_.tab === 'redes' ? '' : filtroEmpresa() + (f_.tab === 'material' ? '' : '<select class="sx2-input js-be-f" data-f="red" aria-label="Red">' + K.ops(lista('redes'), f_.red, 'Todas las redes') + '</select>');
    return cab((f_.tab === 'calendario' || f_.tab === 'tablero' || f_.tab === 'campanas') ? boton({ texto: 'Llevar a Metricool', icono: 'exportar', clase: 'js-be-metricool' }) + (puede('publica') ? boton({ texto: 'Nueva publicación', icono: 'nueva', variante: 'primario', clase: 'js-be-nuevapub' }) : '') : '') +
      '<div class="bc-filtros">' + tabs + '<span class="bc-filtros__sep"></span>' + filtros + '</div>' +
      (f_.tab === 'tablero' ? tablero() : f_.tab === 'campanas' ? campanas() : f_.tab === 'redes' ? K.tablaRedes(K.empresas()) : f_.tab === 'material' ? puertas('Publicaciones', 'Reels, carruseles, historias y estados.', 'publicaciones') + puertas('Logos y marca', 'Siempre desde aquí, para no usar uno antiguo.', 'logos') + puertas('Fotos y capturas', 'Para armar piezas nuevas.', 'fotos') + puertas('Documentos', 'Textos, guías y programación.', 'documentos') : calendario());
  }
  function editarPub(p, fecha, copia) {
    var nueva = !p || !!copia, solo = !puede('publica'); p = p || { empresa_id: f_.emp, redes: f_.red ? [f_.red] : [], formato: 'POST', estado: 'IDEA', fecha: fecha || '' };
    var inp = function (n, v, x) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v || '') + '"' + (x || '') + ' />'; };
    if (solo) {
      var r = function (k, v) { return v ? '<dt>' + k + '</dt><dd>' + v + '</dd>' : ''; }, ln = function (v) { return v ? '<a href="' + U.esc(v) + '" target="_blank" rel="noopener">Abrir</a>' : ''; };
      U.drawer({ titulo: p.titulo, subtitulo: '<span class="sx2-tenue">' + U.esc(nomEmp(p.empresa_id)) + '</span>', cuerpo: '<dl class="bb-ficha">' + r('Etapa', U.esc(nom('estado_pub', p.estado))) + r('Cuándo', U.esc(p.fecha ? K.fechaTexto(p.fecha) + ' ' + p.hora : 'Sin fecha')) + r('Redes', U.esc(p.redes.map(function (x) { return nom('redes', x); }).join(', '))) + r('Formato', U.esc(nom('formato', p.formato))) + r('Texto', U.esc(p.texto)) + r('Campaña', U.esc(p.campana)) + r('A cargo', U.esc(p.responsable)) + r('Material', ln(p.link_material)) + r('Publicada', ln(p.link_publicado)) + '</dl>' });
      return;
    }
    U.formulario({
      titulo: nueva ? 'Nueva publicación' : 'Editar publicación', ancho: true, boton: nueva ? 'Agregar' : 'Guardar', aviso: nueva ? 'Publicación agregada.' : 'Cambios guardados.',
      campos: U.campo('De qué es', inp('titulo', p.titulo, ' required maxlength="160" placeholder="Reel: cómo firma tu trabajador"')) +
        '<div class="pf-dos">' + U.campo('Empresa', '<select class="sx2-input" name="empresa_id" required>' + K.ops(K.empresas().map(function (e) { return [e.empresa_id, e.nombre]; }), p.empresa_id, 'Elige…') + '</select>') + U.campo('Formato', '<select class="sx2-input" name="formato">' + K.ops(lista('formato'), p.formato) + '</select>') + '</div>' +
        '<fieldset class="bc-fredes"><legend>Dónde se publica</legend><div class="bc-marcas">' + lista('redes').map(function (x) { return '<label><input type="checkbox" name="red" value="' + x[0] + '"' + (p.redes.indexOf(x[0]) !== -1 ? ' checked' : '') + ' /><span>' + K.icoRed(x[0], 16) + U.esc(x[1]) + '</span></label>'; }).join('') + '</div></fieldset>' +
        '<div class="pf-dos">' + U.campo('Fecha', inp('fecha', p.fecha, ' type="date"')) + U.campo('Hora', inp('hora', p.hora, ' type="time"')) + '</div>' +
        U.campo('Texto de la publicación', '<textarea class="sx2-input" name="texto" rows="5" maxlength="4000">' + U.esc(p.texto || '') + '</textarea>') +
        U.campo('Link del material', inp('link_material', p.link_material, ' inputmode="url" placeholder="https://drive.google.com/…"'), 'El video o la imagen que se va a subir.') +
        '<div class="pf-dos">' + U.campo('Etapa', '<select class="sx2-input" name="estado">' + K.ops(lista('estado_pub'), p.estado) + '</select>') + U.campo('A cargo', inp('responsable', p.responsable, ' maxlength="120"')) + '</div>' +
        '<div class="pf-dos">' + U.campo('Campaña', inp('campana', p.campana, ' maxlength="100" placeholder="Lanzamiento GDE"')) + U.campo('Link ya publicado', inp('link_publicado', p.link_publicado, ' inputmode="url" placeholder="https://…"')) + '</div>' +
        U.campo('Notas', '<textarea class="sx2-input" name="notas" rows="2" maxlength="1000">' + U.esc(p.notas || '') + '</textarea>') +
        (nueva ? '' : '<p class="bc-enlaces"><button type="button" class="sx2-enlace js-bef-copia">' + U.ico('copiar', 14) + ' Duplicar para otra fecha o red</button><button type="button" class="sx2-enlace bc-retirar js-bef-quitar">' + U.ico('basura', 14) + ' Quitar del calendario</button></p>'),
      alMontar: function (form, d) {
        var q = form.querySelector('.js-bef-quitar'), dup = form.querySelector('.js-bef-copia');
        if (dup) dup.addEventListener('click', function () { d.cerrar(true); editarPub(Object.assign({}, p, { fecha: '', hora: p.hora, estado: 'PREPARACION', link_publicado: '' }), '', true); });
        if (q) q.addEventListener('click', function () { U.confirmar({ titulo: '¿Quitar «' + p.titulo + '» del calendario?', texto: 'Lo que ya se publicó en las redes no cambia.', boton: 'Quitar', peligro: true }).then(function (si) { if (si) { d.cerrar(); hacer('moverPublicacionBiblioteca', { publicacion_id: p.id, retirar: true }, 'Quitada del calendario.'); } }); });
      },
      enviar: function (v, form) {
        v.redes = [].map.call(form.querySelectorAll('[name=red]:checked'), function (c) { return c.value; }); delete v.red;
        if (!nueva) v.publicacion_id = p.id;
        return api('guardarPublicacionBiblioteca', v);
      },
      listo: recargar
    });
  }

  // Metricool recibe un CSV con SU plantilla («no agregues ni quites columnas»). Por eso se pide la
  // plantilla una vez, se guarda su fila de títulos en este navegador y se llena por nombre de columna.
  var LLAVE = 'sigso_metricool_columnas';
  function filaCsv(l) { var r = [], c = '', q = false; for (var i = 0; i < l.length; i++) { var x = l[i]; if (q) { if (x === '"') { if (l[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === ',' || x === ';') { r.push(c); c = ''; } else c += x; } r.push(c); return r.map(function (x) { return x.trim(); }); }
  function celda(v) { v = String(v === undefined ? '' : v); return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function columnas() { try { return JSON.parse(localStorage.getItem(LLAVE)) || null; } catch (e) { return null; } }
  function valor(col, p) {
    var c = K.normal(col).replace(/\s+/g, ' ').trim(), r = function (x) { return p.redes.indexOf(x) !== -1 ? 'TRUE' : 'FALSE'; };
    var reel = p.formato === 'REEL', hist = p.formato === 'HISTORIA';
    if (c === 'text') return p.texto || p.titulo; if (c === 'date') return p.fecha; if (c === 'time') return p.hora + ':00'; if (c === 'draft') return p.estado === 'PROGRAMADA' ? 'FALSE' : 'TRUE';
    if (/^(facebook|instagram|linkedin|tiktok|youtube)$/.test(c)) return r(c);
    if (/^(twitter\/x|twitter|gbp|pinterest|threads|bluesky)$/.test(c)) return 'FALSE';
    if (c === 'picture url 1') return p.link_material; if (c === 'instagram post type') return r('instagram') === 'TRUE' ? (reel ? 'REEL' : hist ? 'STORY' : 'POST') : '';
    if (c === 'facebook post type') return r('facebook') === 'TRUE' ? (reel ? 'REEL' : hist ? 'STORY' : 'POST') : '';
    if (c === 'youtube video title') return r('youtube') === 'TRUE' ? p.titulo.slice(0, 100) : ''; if (c === 'youtube video type') return r('youtube') === 'TRUE' ? (reel ? 'SHORT' : 'VIDEO') : '';
    return '';
  }
  function listasParaMetricool() {
    return pubs().filter(function (p) { return p.fecha && p.hora && p.fecha >= hoy() && (p.estado === 'APROBADA' || p.estado === 'PROGRAMADA') && p.redes.some(function (r) { return r !== 'whatsapp' && r !== 'web'; }); });
  }
  function metricool() {
    var l = listasParaMetricool(), por = {}; l.forEach(function (p) { (por[p.empresa_id] = por[p.empresa_id] || []).push(p); });
    var ids = Object.keys(por), cols = columnas();
    var d = U.drawer({ titulo: 'Llevar a Metricool', cuerpo: '<div class="bc-ficha">' +
      '<p>Descarga un archivo por empresa y súbelo en Metricool: Calendario, «Importar CSV». Van las publicaciones aprobadas o programadas que tengan fecha y hora.</p>' +
      (cols ? '<p class="bc-listo">' + U.ico('check', 16) + ' Plantilla cargada en este equipo (' + K.plural(cols.length, 'columna', 'columnas') + '). <button type="button" class="sx2-enlace js-bem-plantilla">Cambiarla</button></p>'
        : '<p><b>Primero, una sola vez:</b> en Metricool descarga la plantilla desde «Importar CSV» y cárgala aquí. Así el archivo sale con las columnas exactas que pide.</p><p>' + boton({ texto: 'Cargar la plantilla', icono: 'subir', variante: 'primario', clase: 'js-bem-plantilla' }) + '</p>') +
      (ids.length ? '<ul class="bc-listado">' + ids.map(function (id) { return '<li>' + etiquetaEmp(id) + '<span>' + K.plural(por[id].length, 'publicación', 'publicaciones') + '</span>' + boton({ texto: 'Descargar', icono: 'descargar', sm: true, clase: 'js-bem-csv', datos: { id: id }, deshabilitado: !cols }) + '</li>'; }).join('') + '</ul>'
        : '<p>Todavía no hay ninguna lista: necesita fecha, hora y estar aprobada.</p>') +
      '<p class="sx2-tenue">En Metricool elige la fecha como AAAA-MM-DD y la hora como 00:00:00. El material debe estar abierto en Drive con «Cualquier persona con el enlace».</p></div>' });
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('.js-bem-csv');
      if (ev.target.closest('.js-bem-plantilla')) {
        var i = document.createElement('input'); i.type = 'file'; i.accept = '.csv,text/csv';
        i.addEventListener('change', function () { if (!i.files[0]) return; i.files[0].text().then(function (t) {
          var c = filaCsv(t.replace(/^\ufeff/, '').split(/\r?\n/)[0] || ''), n = c.map(K.normal);
          if (n.indexOf('text') === -1 || n.indexOf('date') === -1 || n.indexOf('time') === -1) { aviso('Ese archivo no es la plantilla de Metricool: le faltan las columnas Text, Date o Time.', 'error'); return; }
          try { localStorage.setItem(LLAVE, JSON.stringify(c)); } catch (e) { aviso('Este navegador no dejó guardar la plantilla.', 'error'); return; }
          d.cerrar(); metricool();
        }); });
        i.click();
      } else if (b && cols) {
        var id = b.getAttribute('data-id'), csv = '\ufeff' + [cols].concat(por[id].map(function (p) { return cols.map(function (c) { return valor(c, p); }); })).map(function (f) { return f.map(celda).join(','); }).join('\r\n');
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'metricool-' + id + '-' + hoy() + '.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }
    });
  }

  // --- Mascotas ---------------------------------------------------------------------------------------
  function mascotas() {
    return cabecera('Mascotas y stickers', 'Quién es cada personaje, a qué empresa acompaña y todo su material.', (puede('administra') ? boton({ texto: 'Agregar mascota', icono: 'nueva', clase: 'js-ba-mascota' }) : '') + boton({ texto: 'Pedir un sticker', icono: 'bombilla', variante: 'primario', clase: 'js-bc-pedir', datos: { tipo: 'sticker' } }), 'mascotas') +
      '<div class="bc-elenco">' + (K.d().mascotas || []).map(function (m) { return '<button type="button" class="js-bc-irmas" data-m="' + U.esc(m.id) + '" style="' + K.vars({ color: m.color }) + '"><img src="' + U.esc(m.imagen) + '" alt="" loading="lazy" referrerpolicy="no-referrer" /><b>' + U.esc(m.nombre) + '</b><span>' + U.esc(m.empresas.map(nomEmp).join(', ')) + '</span></button>'; }).join('') + '</div>' + (K.d().mascotas || []).map(function (m) {
      var re = new RegExp('\\b' + K.slug(m.nombre).replace(/-/g, '\\W+') + '\\b'), l = K.piezas().filter(function (p) { return re.test(K.normal(p.t + ' ' + (p.g || '') + ' ' + (p.d || ''))) || (p.s === 'mascotas' && p.g === m.nombre); });
      return '<section class="bc-mas-f" id="bc-m-' + U.esc(m.id) + '" tabindex="-1" style="' + K.vars({ color: m.color }) + '"><div class="bc-mas-f__img"><img src="' + U.esc(m.imagen) + '" alt="' + U.esc(m.nombre) + '" referrerpolicy="no-referrer" /></div><div class="bc-mas-f__txt"><h2>' + U.esc(m.nombre) + '</h2><p class="bc-mas-f__que">' + U.esc(m.que) + '</p><p>' + U.esc(m.descripcion) + '</p>' +
        '<p class="bc-mas-f__emp">' + m.empresas.map(function (id) { return K.empresa(id) ? '<a href="' + K.hrefDe('empresa:' + id) + '" data-bcir="empresa:' + id + '">' + U.esc(nomEmp(id)) + '</a>' : ''; }).join('') + m.redes.map(function (r) { return '<a href="' + U.esc(r.url) + '" target="_blank" rel="noopener">' + K.icoRed(r.red, 15) + U.esc(K.nombreDe(K.d().redes, r.red)) + '</a>'; }).join('') + (/^assets\/mascotas\//.test(m.imagen) ? '<a href="' + U.esc(m.imagen) + '" download="' + U.esc(m.nombre) + '.webp">' + U.ico('descargar', 15) + 'Descargar sticker</a>' : '') + (puede('administra') ? '<button type="button" class="js-ba-mascota" data-m="' + U.esc(m.id) + '">' + U.ico('editar', 15) + 'Editar</button><button type="button" class="js-ba-sticker" data-m="' + U.esc(m.id) + '">' + U.ico('nueva', 15) + 'Agregar material</button>' : '') + '</p></div></section>' +
        (l.length ? '<div class="bc-rejilla" role="list">' + l.slice(0, 40).map(function (p) { return K.tarjeta(p); }).join('') + '</div>' : /^assets\/mascotas\//.test(m.imagen) ? '' : '<p class="bc-bloque__sub">Su material todavía no está en Drive. Cuando tenga link, aparecerá aquí.</p>');
    }).join('');
  }

  // --- Ideas y pedidos -----------------------------------------------------------------------------------
  function idea(o, antes) {
    o = antes || Object.assign({ empresa_id: f_.emp }, o || {});
    var ta = function (n, v, filas, max, x) { return '<textarea class="sx2-input" name="' + n + '" rows="' + filas + '" maxlength="' + max + '"' + (x || '') + '>' + U.esc(v || '') + '</textarea>'; };
    U.formulario({
      titulo: antes ? 'Editar la idea' : 'Pedir o proponer un material', ancho: true, boton: antes ? 'Guardar' : 'Enviar', aviso: antes ? 'Cambios guardados.' : 'Quedó anotado. Te avisamos cuando respondan.',
      campos: '<div class="pf-dos">' + U.campo('Qué se necesita', '<select class="sx2-input" name="tipo" required>' + K.ops(lista('idea'), o.tipo, 'Elige…') + '</select>') + U.campo('De qué empresa', '<select class="sx2-input" name="empresa_id">' + K.ops(K.empresas().map(function (e) { return [e.empresa_id, e.nombre]; }), o.empresa_id, 'De todas o no sé') + '</select>') + '</div>' +
        U.campo('En pocas palabras', '<input class="sx2-input" name="titulo" required maxlength="160" placeholder="Capacitación para ingresar un trabajador" value="' + U.esc(o.titulo || '') + '" />') +
        U.campo('La idea principal', ta('idea', o.idea, 4, 2000, ' required placeholder="Qué debería mostrar o explicar"')) + U.campo('Para quién es', '<input class="sx2-input" name="para_quien" maxlength="300" placeholder="Clientes nuevos, el equipo de ventas…" value="' + U.esc(o.para_quien || '') + '" />') +
        U.campo('Qué hay que tener en cuenta', ta('consideraciones', o.consideraciones, 3, 2000, ' placeholder="Datos que no pueden faltar, tono, cosas que evitar"')) +
        '<div class="pf-dos">' + U.campo('Un ejemplo que te guste', '<input class="sx2-input" name="referencia" inputmode="url" placeholder="https://…" value="' + U.esc(o.referencia || '') + '" />') + U.campo('Para cuándo', '<input class="sx2-input" type="date" name="para_cuando" value="' + U.esc(o.para_cuando || '') + '" />') + '</div>',
      enviar: function (v) { if (antes) v.idea_id = antes.id; return api('guardarIdeaBiblioteca', v); },
      listo: function () { recargar(); }
    });
  }
  function responderIdea(i) {
    U.formulario({ titulo: 'Responder la idea', subtitulo: '<span class="sx2-tenue">' + U.esc(i.titulo) + '</span>', aviso: 'Respuesta guardada.',
      campos: U.campo('Cómo queda', '<select class="sx2-input" name="estado">' + K.ops(lista('estado_idea'), i.estado) + '</select>') + U.campo('Quién lo hace', '<input class="sx2-input" name="responsable" maxlength="120" value="' + U.esc(i.responsable) + '" />') +
        U.campo('Respuesta', '<textarea class="sx2-input" name="respuesta" rows="4" maxlength="1200">' + U.esc(i.respuesta) + '</textarea>') + U.campo('Link del material terminado', '<input class="sx2-input" name="resultado_link" inputmode="url" placeholder="https://…" value="' + U.esc(i.resultado_link) + '" />'),
      enviar: function (v) { v.idea_id = i.id; return api('responderIdeaBiblioteca', v); }, listo: recargar });
  }
  function ideas() {
    var todas = (e_.ideas || []).filter(function (i) { return !f_.emp || i.empresa_id === f_.emp; });
    var l = todas.filter(function (i) { return f_.estIdea ? i.estado === f_.estIdea : i.estado !== 'DESCARTADA'; });
    var nueva = boton({ texto: 'Pedir o proponer', icono: 'nueva', variante: 'primario', clase: 'js-bc-pedir' });
    return cabecera('Ideas y pedidos', '¿Falta una capacitación, un flyer, un video? Pídelo aquí y apoya lo que otros ya pidieron.', nueva, 'ideas') +
      '<div class="bc-filtros">' + pestanas('estIdea', [['', 'En marcha']].concat(lista('estado_idea').map(function (s) { return [s[0], s[1], todas.filter(function (i) { return i.estado === s[0]; }).length]; })), f_.estIdea) + '<span class="bc-filtros__sep"></span>' + filtroEmpresa() + '</div>' +
      (l.length ? '<div class="bc-ideas">' + l.map(function (i) {
        return '<article class="bc-idea"><button type="button" class="bc-idea__voto js-be-voto" data-id="' + U.esc(i.id) + '" aria-pressed="' + i.votada + '" aria-label="' + (i.votada ? 'Quitar tu apoyo' : 'Apoyar') + ': ' + U.esc(i.titulo) + '">' + U.ico('arriba', 16) + '<b>' + K.num(i.votos) + '</b></button><div class="bc-idea__c">' +
          '<p class="bc-idea__m"><span class="bc-estado bc-estado--' + i.estado + '">' + U.esc(nom('estado_idea', i.estado)) + '</span>' + U.esc(nom('idea', i.tipo)) + etiquetaEmp(i.empresa_id) + '</p><h2>' + U.esc(i.titulo) + '</h2><p>' + U.esc(i.idea) + '</p>' +
          (i.para_quien ? '<p><b>Para:</b> ' + U.esc(i.para_quien) + '</p>' : '') + (i.consideraciones ? '<p><b>Tener en cuenta:</b> ' + U.esc(i.consideraciones) + '</p>' : '') +
          (i.respuesta || i.responsable || i.resultado_link ? '<div class="bc-resp">' + (i.respuesta ? '<p>' + U.esc(i.respuesta) + '</p>' : '') + (i.responsable ? '<p><b>A cargo:</b> ' + U.esc(i.responsable) + '</p>' : '') + (i.resultado_link ? '<p><a href="' + U.esc(i.resultado_link) + '" target="_blank" rel="noopener">Ver el material terminado</a></p>' : '') + '</div>' : '') +
          '<footer><span>' + U.esc(i.autor) + ', ' + U.esc(cuando(i.fecha)) + (i.para_cuando ? '. Para el ' + U.esc(K.fechaTexto(i.para_cuando, true)) : '') + '</span>' + (i.referencia ? '<a href="' + U.esc(i.referencia) + '" target="_blank" rel="noopener">Ver ejemplo</a>' : '') +
          (puede('revisa') ? '<button type="button" class="sx2-enlace js-be-rideas" data-id="' + U.esc(i.id) + '">Responder</button>' : '') + (puede('revisa') || (i.mia && i.estado === 'NUEVA') ? '<button type="button" class="sx2-enlace js-be-eidea" data-id="' + U.esc(i.id) + '">Editar</button><button type="button" class="sx2-enlace js-be-qidea" data-id="' + U.esc(i.id) + '">Quitar</button>' : '') + '</footer></div></article>';
      }).join('') + '</div>' : vacio('bombilla', f_.estIdea || f_.emp ? 'No hay ideas con ese filtro' : 'Todavía nadie ha pedido nada', 'Cuenta qué material te haría más fácil el trabajo.', nueva));
  }

  // --- Comentarios -------------------------------------------------------------------------------------
  function comentar(destino, id, titulo) {
    U.formulario({ titulo: 'Comentar', subtitulo: '<span class="sx2-tenue">' + U.esc(titulo) + '</span>', boton: 'Enviar', aviso: 'Comentario enviado. Te avisamos cuando respondan.',
      campos: '<fieldset class="bc-fredes"><legend>¿Qué pasa con este material?</legend><div class="bc-marcas">' + lista('comentario').map(function (x, i) { return '<label><input type="radio" name="tipo" value="' + x[0] + '"' + (i ? '' : ' checked') + ' /><span>' + U.esc(x[1]) + '</span></label>'; }).join('') + '</div></fieldset>' +
        U.campo('Cuéntalo', '<textarea class="sx2-input" name="texto" rows="5" required maxlength="1200" placeholder="El teléfono del final es el antiguo"></textarea>', 'Lo lee solo quien revisa el material.'),
      enviar: function (v) { v.destino = destino; v.destino_id = id; return api('comentarMaterialBiblioteca', v); }, listo: function () { recargar(); } });
  }
  function comentario(c, corto) {
    return '<article class="bc-com"><p class="bc-idea__m"><span class="bc-estado bc-estado--' + c.estado + '">' + U.esc(nom('estado_comentario', c.estado)) + '</span>' + U.esc(nom('comentario', c.tipo)) + (corto ? '' : etiquetaEmp(c.empresa_id)) + '</p>' + (corto ? '' : '<h2>' + U.esc(c.titulo) + '</h2>') + '<p>' + U.esc(c.texto) + '</p>' +
      (c.respuesta ? '<div class="bc-resp"><p>' + U.esc(c.respuesta) + '</p><p><small>' + U.esc(c.respondido_por) + ', ' + U.esc(cuando(c.respondido_en)) + '</small></p></div>' : '') + '<footer><span>' + U.esc(c.autor) + ', ' + U.esc(cuando(c.fecha)) + '</span>' +
      (corto ? '' : (c.destino !== 'empresa' ? '<button type="button" class="sx2-enlace js-be-vermat" data-id="' + U.esc(c.id) + '">Ver el material</button>' : '') + (puede('revisa') ? '<button type="button" class="sx2-enlace js-be-rcom" data-id="' + U.esc(c.id) + '">Responder</button>' : '') + (puede('revisa') || c.estado === 'NUEVO' ? '<button type="button" class="sx2-enlace js-be-qcom" data-id="' + U.esc(c.id) + '">Quitar</button>' : '')) + '</footer></article>';
  }
  /** Lo que se comentó de un material, para su ficha. */
  function comentariosDe(destino, id) {
    if (!e_ || e_.error) return '';
    var l = e_.comentarios.filter(function (c) { return c.destino === destino && c.destino_id === id; });
    return '<section class="bc-coms"><h3>Comentarios</h3>' + l.map(function (c) { return comentario(c, true); }).join('') + '<p>' + boton({ texto: 'Avisar un error o proponer un cambio', icono: 'comentario', clase: 'js-bce-comentar' }) + '</p></section>';
  }
  function opiniones() {
    var rev = puede('revisa'), todos = e_.comentarios.filter(function (c) { return !f_.emp || c.empresa_id === f_.emp; }), est = rev ? f_.estCom : '';
    var l = todos.filter(function (c) { return !est || c.estado === est; });
    return cabecera(rev ? 'Comentarios' : 'Tus comentarios', rev ? 'Lo que la gente avisó del material. Al responder, le llega el aviso.' : 'Lo que avisaste del material y qué te respondieron.', '') +
      (rev ? '<div class="bc-filtros">' + pestanas('estCom', lista('estado_comentario').map(function (s) { return [s[0], s[1], todos.filter(function (c) { return c.estado === s[0]; }).length]; }).concat([['', 'Todos', todos.length]]), est) + '<span class="bc-filtros__sep"></span>' + filtroEmpresa() + '</div>' : '') +
      (l.length ? '<div class="bc-ideas bc-ideas--com">' + l.map(function (c) { return comentario(c); }).join('') + '</div>' : vacio('comentario', rev ? 'Nada pendiente aquí' : 'No has dejado comentarios', 'Abre cualquier material y toca «Avisar un error o proponer un cambio».'));
  }
  function responderCom(c) {
    U.formulario({ titulo: 'Responder', subtitulo: '<span class="sx2-tenue">' + U.esc(c.autor + ': ' + c.texto) + '</span>', aviso: 'Respuesta enviada.',
      campos: U.campo('Cómo queda', '<select class="sx2-input" name="estado">' + K.ops(lista('estado_comentario').filter(function (x) { return x[0] !== 'NUEVO'; }), c.estado === 'NUEVO' ? 'LISTO' : c.estado) + '</select>') + U.campo('Respuesta', '<textarea class="sx2-input" name="respuesta" rows="4" maxlength="1200">' + U.esc(c.respuesta) + '</textarea>'),
      enviar: function (v) { v.comentario_id = c.id; return api('responderComentarioBiblioteca', v); }, listo: recargar });
  }

  // --- Contactos y credenciales ----------------------------------------------------------------------------
  function gente() {
    var w = K.normal(f_.busca).split(/\s+/).filter(Boolean);
    return (e_.contactos || []).filter(function (c) { var t = K.normal([c.nombre, c.cargo, c.area, c.correo, c.telefono, c.empresa, nomEmp(c.empresa_id)].join(' ')); return (!f_.emp || c.empresa_id === f_.emp) && (!f_.falta || !c[f_.falta]) && w.every(function (x) { return t.indexOf(x) !== -1; }); });
  }
  function credencial(c) {
    var e = K.empresa(c.empresa_id);
    return '<article class="bc-cred" style="' + K.vars(e || { color: '#4a5568' }) + '"><header>' + (e ? K.logo(e) : '<b>' + U.esc(c.empresa || 'Sin empresa') + '</b>') + '</header><div class="bc-cred__c">' + U.avatar({ nombre: c.nombre, email: c.correo, foto: c.foto }, 'lg') + '<h3>' + U.esc(c.nombre) + '</h3><p>' + U.esc(c.cargo || 'Sin cargo anotado') + '</p>' + (c.area ? '<small>' + U.esc(c.area) + '</small>' : '') + '</div>' +
      '<footer>' + (c.correo ? '<button type="button" class="js-be-copiar" data-t="' + U.esc(c.correo) + '" title="Copiar correo">' + U.ico('correo', 14) + '<span>' + U.esc(c.correo) + '</span></button>' : '') + (c.telefono ? '<a href="tel:' + U.esc(c.telefono.replace(/[^+\d]/g, '')) + '">' + U.ico('comentario', 14) + '<span>' + U.esc(c.telefono) + '</span></a>' : '') +
      (c.credencial_link ? '<a href="' + U.esc(c.credencial_link) + '" target="_blank" rel="noopener">' + U.ico('gafete', 14) + '<span>Ver su credencial</span></a>' : '') +
      (puede('administra') ? '<div class="bc-cred__ed"><button type="button" class="js-be-contacto" data-id="' + U.esc(c.id) + '" aria-label="Editar a ' + U.esc(c.nombre) + '">' + U.ico('editar', 14) + 'Editar</button><button type="button" class="js-be-qcontacto" data-id="' + U.esc(c.id) + '" aria-label="Quitar a ' + U.esc(c.nombre) + '">' + U.ico('basura', 14) + 'Quitar</button></div>' : '') + '</footer></article>';
  }
  function filaContacto(c) {
    return '<tr><th scope="row">' + U.esc(c.nombre) + '</th><td>' + U.esc(c.cargo) + '</td><td>' + U.esc(c.area) + '</td><td>' + (c.correo ? '<a href="mailto:' + U.esc(c.correo) + '">' + U.esc(c.correo) + '</a>' : '') + '</td><td>' + U.esc(c.telefono) + '</td><td>' + (puede('administra') ? '<button type="button" class="sx2-enlace js-be-contacto" data-id="' + U.esc(c.id) + '">Editar</button> <button type="button" class="sx2-enlace js-be-qcontacto" data-id="' + U.esc(c.id) + '">Quitar</button>' : '') + '</td></tr>';
  }
  function cuerpoContactos() {
    var l = gente(), por = {}, orden = [];
    l.forEach(function (c) { var k = c.empresa_id || c.empresa || ''; if (!por[k]) { por[k] = []; orden.push(k); } por[k].push(c); });
    orden.sort(function (a, b) { return (a ? 0 : 1) - (b ? 0 : 1) || por[b].length - por[a].length; });
    if (!l.length) return vacio('persona', (e_.contactos || []).length ? 'Nadie con ese filtro' : 'Todavía no hay contactos', puede('administra') ? 'Agrégalos uno por uno o pega una lista desde Excel.' : '');
    var correos = l.filter(function (c) { return c.correo; }).length;
    return '<p class="bc-cuenta" role="status">' + K.plural(l.length, 'persona', 'personas') + (correos ? ' <button type="button" class="sx2-enlace js-be-correos">' + U.ico('copiar', 14) + ' Copiar ' + (correos === 1 ? 'su correo' : 'los ' + correos + ' correos') + '</button><button type="button" class="sx2-enlace js-ba-escribir">' + U.ico('correo', 14) + ' Escribirles en copia oculta</button>' : '') + '<button type="button" class="sx2-enlace js-ba-bajar">' + U.ico('descargar', 14) + ' Descargar lista</button></p>' + orden.map(function (k) {
      return '<section class="bc-bloque"><h2>' + U.esc(nomEmp(k) || k || 'Sin empresa asignada') + '</h2>' + (f_.modo === 'lista' ? '<div class="bc-tabla bc-tabla--gente"><table><thead><tr><th scope="col">Nombre</th><th scope="col">Cargo</th><th scope="col">Área</th><th scope="col">Correo</th><th scope="col">Teléfono</th><th scope="col"><span class="sx2-oculto-visual">Acciones</span></th></tr></thead><tbody>' + por[k].map(filaContacto).join('') + '</tbody></table></div>'
        : '<div class="bc-creds">' + por[k].map(credencial).join('') + '</div>') + '</section>'; }).join('');
  }
  function contactos() {
    var cab = function (a) { return cabecera('Contactos y credenciales', 'Quién trabaja en cada empresa, con su cargo y cómo ubicarlo.', a, 'contactos'); };
    if (!puede('contactos')) return cab('') + vacio('candado', 'Los contactos no están disponibles para tu cuenta', 'Son datos personales: los ven Marketing, jefaturas y gerencia.');
    return cab(puede('administra') ? boton({ texto: 'Pegar una lista', icono: 'portapapeles', clase: 'js-ba-pegar' }) + boton({ texto: 'Agregar persona', icono: 'nueva', variante: 'primario', clase: 'js-be-contacto' }) : '') + '<div class="bc-filtros"><label class="bc-buscar">' + U.ico('lupa', 18) + '<input class="js-be-busca" type="search" placeholder="Nombre, cargo o correo" aria-label="Buscar contactos" value="' + U.esc(f_.busca) + '" /></label>' + filtroEmpresa() + (puede('administra') ? '<select class="sx2-input js-be-f" data-f="falta" aria-label="Qué le falta">' + K.ops([['correo', 'Sin correo'], ['cargo', 'Sin cargo'], ['telefono', 'Sin teléfono'], ['empresa_id', 'Sin empresa'], ['foto', 'Sin foto']], f_.falta, 'Con y sin datos') + '</select>' : '') + '<span class="bc-filtros__sep"></span>' + pestanas('modo', [['credenciales', 'Credenciales'], ['lista', 'Lista']], f_.modo) + '</div><div id="be-cuerpo" class="bc-cuerpo">' + cuerpoContactos() + '</div>';
  }
  function quitarContacto(c) {
    return U.confirmar({ titulo: '¿Quitar a ' + c.nombre + ' de los contactos?', texto: 'Queda en la papelera por si vuelve.' + (c.sigso ? ' Su cuenta de SIGSO no cambia.' : ''), boton: 'Quitar', peligro: true }).then(function (si) { if (si) hacer('guardarContactoBiblioteca', { contacto_id: c.id, retirar: true }, 'Persona quitada.'); return si; });
  }
  function editarContacto(c, emp) {
    var nuevo = !c; c = c || { empresa_id: emp || f_.emp };
    var inp = function (n, v, x) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v || '') + '"' + (x || '') + ' />'; };
    U.formulario({ titulo: nuevo ? 'Agregar persona' : 'Editar a ' + c.nombre, aviso: 'Persona guardada.',
      campos: (c.sigso ? '<p class="bc-nota">Viene del directorio de SIGSO. Lo que cambies aquí vale solo para la Biblioteca.</p>' : '') + U.campo('Empresa', '<select class="sx2-input" name="empresa_id" required>' + K.ops(K.empresas().map(function (e) { return [e.empresa_id, e.nombre]; }), c.empresa_id, 'Elige…') + '</select>') + U.campo('Nombre', inp('nombre', c.nombre, ' required maxlength="120"')) + U.campo('Cargo', inp('cargo', c.cargo, ' maxlength="120"')) + U.campo('Área', inp('area', c.area, ' maxlength="80"')) +
        U.campo('Correo', inp('correo', c.correo, ' type="email"')) + U.campo('Teléfono', inp('telefono', c.telefono, ' inputmode="tel" placeholder="+56 9 …"')) + U.campo('Foto', inp('foto', c.foto, ' inputmode="url" placeholder="https://drive.google.com/…"'), 'Link de la foto en Drive.') + U.campo('Su credencial', inp('credencial_link', c.credencial_link, ' inputmode="url" placeholder="https://drive.google.com/…"'), 'Link del diseño o PDF de su credencial.') + U.campo('Nota', inp('nota', c.nota, ' maxlength="400" placeholder="Asesorías que atiende, horario…"')) + '<label class="bc-check"><input type="checkbox" name="credencial" value="true"' + (c.credencial ? ' checked' : '') + ' /> Tiene credencial impresa</label>' +
        (nuevo ? '' : '<p><button type="button" class="sx2-enlace bc-retirar js-bef-quitar">' + U.ico('basura', 14) + ' Quitar de los contactos</button></p>'),
      alMontar: function (form, d) { var q = form.querySelector('.js-bef-quitar'); if (q) q.addEventListener('click', function () { quitarContacto(c).then(function (si) { if (si) d.cerrar(); }); }); },
      enviar: function (v, form) { v.credencial = form.credencial.checked; if (!nuevo) v.contacto_id = c.id; return api('guardarContactoBiblioteca', v); }, listo: recargar });
  }
  function equipoDe(e) {
    if (!puede('contactos')) return '';
    var l = (e_.contactos || []).filter(function (c) { return c.empresa_id === e.empresa_id; });
    var adm = puede('administra') && e.grupo !== 'interno';
    return l.length || adm ? '<section class="bc-bloque"><header class="bc-bloque__cab"><h2>Su equipo</h2>' + (l.length ? '<button type="button" class="sx2-enlace js-be-equipo" data-id="' + U.esc(e.empresa_id) + '">Ver ' + (l.length === 1 ? 'el contacto' : 'los ' + l.length + ' contactos') + U.ico('derecha', 14) + '</button>' : '') + '</header><div class="bc-creds">' + l.slice(0, adm ? 7 : 8).map(credencial).join('') +
      (adm ? '<button type="button" class="bc-cred bc-cred--nueva js-be-contacto" data-emp="' + U.esc(e.empresa_id) + '">' + U.ico('nueva', 22) + '<b>Agregar persona</b><span>' + (l.length ? 'Alguien que falte en ' + U.esc(e.nombre) : 'Todavía no hay nadie de ' + U.esc(e.nombre)) + '</span></button>' : '') + '</div></section>' : '';
  }

  // --- Por fecha -----------------------------------------------------------------------------------------
  function fechas() {
    var campo = f_.fecha, de = function (p) { return campo === 'c' ? p.c : campo === 'fc' ? p.fc || p.fe : p.fm; };
    var base = K.piezas().filter(function (p) { return !f_.emp || p.e === f_.emp; }), l = base.filter(de).sort(function (a, b) { return de(b).localeCompare(de(a)); }), sin = base.length - l.length;
    var anos = {}, orden = [];
    l.forEach(function (p) { var a = de(p).slice(0, 4), m = de(p).slice(0, 7); if (!anos[a]) { anos[a] = { n: 0, m: {}, o: [] }; orden.push(a); } anos[a].n++; if (!anos[a].m[m]) { anos[a].m[m] = []; anos[a].o.push(m); } anos[a].m[m].push(p); });
    return cabecera('Por fecha', 'Todo el material ordenado por año y mes.', '', 'fechas') + '<div class="bc-filtros">' + pestanas('fecha', [['fm', 'Modificado'], ['fc', 'Creado'], ['c', 'Agregado a la Biblioteca']], campo) + '<span class="bc-filtros__sep"></span>' + filtroEmpresa() + '</div>' +
      (l.length ? orden.map(function (a, i) {
        return '<section class="bc-ano"><h2>' + a + '<small>' + K.plural(anos[a].n, 'material', 'materiales') + '</small></h2><div>' + anos[a].o.map(function (m, j) {
          var suyas = anos[a].m[m], g = {}; suyas.forEach(function (p) { var k = p.e + '|' + p.s + '|' + (p.g || ''); (g[k] = g[k] || []).push(p); });
          return '<details class="bc-mes"' + (i === 0 && j < 2 ? ' open' : '') + '><summary>' + K.MESES[Number(m.slice(5)) - 1] + '<span>' + K.plural(suyas.length, 'material', 'materiales') + '</span></summary><ul class="bc-linea">' + Object.keys(g).map(function (k) {
            var x = g[k], p = x[0], ruta = 'empresa:' + p.e + ':' + p.s + ':' + K.porGrupo([p])[0].id;
            return '<li><a href="' + K.hrefDe(ruta) + '" data-bcir="' + U.esc(ruta) + '">' + K.caratula(p, true) + '<span><b>' + U.esc(x.length === 1 ? p.t : p.g || K.nombreDe(K.d().secciones, p.s)) + '</b><small>' + U.esc(nomEmp(p.e) + ' · ' + K.nombreDe(K.d().secciones, p.s)) + '</small></span><i>' + (x.length === 1 ? U.esc(K.fechaTexto(de(p), true)) : K.plural(x.length, 'material', 'materiales')) + '</i></a></li>'; }).join('') + '</ul></details>'; }).join('') + '</div></section>'; }).join('') : vacio('calendario', 'Nada con esa fecha', 'Drive no entrega esa fecha de todo el material. Prueba con «Modificado».')) +
      (l.length && sin ? '<p class="bc-bloque__sub">' + K.plural(sin, 'material no tiene', 'materiales no tienen') + ' esa fecha.</p>' : '');
  }

  // --- Permisos --------------------------------------------------------------------------------------------
  function permisos() {
    var l = (e_ && e_.permisos) || [];
    var d = U.drawer({ titulo: 'Quién revisa y quién ve qué', cuerpo: '<div class="bc-ficha"><p>Quien administra la Biblioteca siempre puede todo. Aquí le das permiso a alguien más.</p>' + lista('permisos').map(function (p) {
      var s = l.filter(function (x) { return x.permiso === p[0]; });
      return '<section class="bc-perm"><h3>' + U.esc(p[1]) + '</h3>' + (s.length ? '<ul>' + s.map(function (x) { return '<li><span>' + U.esc(x.nombre) + '<small>' + U.esc(x.correo) + '</small></span>' + boton({ soloIcono: true, icono: 'equis', titulo: 'Quitar permiso a ' + x.nombre, sm: true, variante: 'fantasma', clase: 'js-bep-quitar', datos: { p: p[0], c: x.correo } }) + '</li>'; }).join('') + '</ul>' : '<p class="sx2-tenue">Nadie más por ahora.</p>') +
        '<form class="js-bep-form" data-p="' + p[0] + '"><input class="sx2-input" type="email" required placeholder="correo@empresa.cl" aria-label="Correo para: ' + U.esc(p[1]) + '" />' + boton({ texto: 'Dar permiso', tipo: 'submit' }) + '</form></section>'; }).join('') + '</div>' });
    var guardar = function (datos, t) { return hacer('guardarPermisoBiblioteca', datos, t).then(function (r) { if (r && r.ok) { d.cerrar(true); permisos(); } }); };
    d.el.addEventListener('submit', function (ev) { var f = ev.target.closest('.js-bep-form'); if (!f) return; ev.preventDefault(); var i = f.querySelector('input'); if (i.value.trim()) guardar({ permiso: f.getAttribute('data-p'), correo: i.value.trim() }, 'Permiso dado.'); });
    d.el.addEventListener('click', function (ev) {
      var q = ev.target.closest('.js-bep-quitar'), b = ev.target.closest('.js-bep-form button');
      if (q) guardar({ permiso: q.getAttribute('data-p'), correo: q.getAttribute('data-c'), quitar: true }, 'Permiso quitado.');
      else if (b && b.type !== 'submit') { ev.preventDefault(); b.closest('form').requestSubmit(); }
    });
  }

  // --- Eventos ----------------------------------------------------------------------------------------------
  function de(l, id) { return (l || []).filter(function (x) { return x.id === id; })[0]; }
  function quitar(t, texto, accion, datos) { U.confirmar({ titulo: t, texto: texto || 'Queda en la papelera.', boton: 'Quitar', peligro: true }).then(function (si) { if (si) hacer(accion, datos, 'Quitado.'); }); }
  function click(ev) {
    var x, id, t = ev.target; if (!e_ || e_.error) return false;
    x = t.closest('.js-bc-irmas');
    if (x) { var fm = document.getElementById('bc-m-' + x.getAttribute('data-m')); if (fm) { fm.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); fm.focus({ preventScroll: true }); } return true; }
    if ((x = t.closest('.js-be-op'))) { f_[x.getAttribute('data-f')] = x.getAttribute('data-v'); pintar(); return true; }
    if ((x = t.closest('.js-be-mes'))) { f_.mes = moverMes(f_.mes || hoy().slice(0, 7), Number(x.getAttribute('data-n'))); pintar(); return true; }
    if ((x = t.closest('.js-be-nuevapub'))) { editarPub(null, x.getAttribute('data-f')); return true; }
    if (t.closest('.js-be-metricool')) { metricool(); return true; }
    if (t.closest('.js-be-correos')) { K.copiar(gente().map(function (c) { return c.correo; }).filter(Boolean).join('; '), 'Correos copiados.'); return true; }
    if ((x = t.closest('.js-be-copiar'))) { K.copiar(x.getAttribute('data-t'), 'Copiado.'); return true; }
    if ((x = t.closest('[data-id]'))) {
      id = x.getAttribute('data-id');
      if (x.matches('.js-be-pub')) editarPub(de(e_.publicaciones, id));
      else if (x.matches('.js-be-pasar')) hacer('moverPublicacionBiblioteca', { publicacion_id: id, estado: x.getAttribute('data-v') }, 'Etapa cambiada.');
      else if (x.matches('.js-be-voto')) hacer('votarIdeaBiblioteca', { idea_id: id });
      else if (x.matches('.js-be-rideas')) responderIdea(de(e_.ideas, id));
      else if (x.matches('.js-be-eidea')) idea(null, de(e_.ideas, id));
      else if (x.matches('.js-be-qidea')) quitar('¿Quitar esta idea?', 'Deja de verse para todos.', 'guardarIdeaBiblioteca', { idea_id: id, retirar: true });
      else if (x.matches('.js-be-rcom')) responderCom(de(e_.comentarios, id));
      else if (x.matches('.js-be-qcom')) quitar('¿Quitar este comentario?', '', 'responderComentarioBiblioteca', { comentario_id: id, retirar: true });
      else if (x.matches('.js-be-vermat')) { var c = de(e_.comentarios, id); if (c.destino === 'video') K.ctx().ir('video:' + c.destino_id); else SigsoBiblioCentro.abrir(c.destino_id); }
      else if (x.matches('.js-be-qcontacto')) quitarContacto(de(e_.contactos, id));
      else if (x.matches('.js-be-equipo')) { f_.emp = id; f_.busca = f_.falta = ''; K.ctx().ir('contactos'); }
      else if (x.matches('.js-be-contacto')) editarContacto(de(e_.contactos, id));
      else return false;
      return true;
    }
    if ((x = t.closest('.js-be-contacto'))) { editarContacto(null, x.getAttribute('data-emp')); return true; }
    return false;
  }
  function entrada(ev) {
    if (!ev.target.matches('.js-be-busca')) return false;
    f_.busca = ev.target.value; var c = document.getElementById('be-cuerpo'); if (c) c.innerHTML = cuerpoContactos();
    return true;
  }
  function cambio(ev) { if (ev.target.matches('.js-be-f')) { f_[ev.target.getAttribute('data-f')] = ev.target.value; pintar(); } }

  var VISTAS = { comercial: comercial, marketing: marketing, mascotas: mascotas, ideas: ideas, opiniones: opiniones, contactos: contactos, fechas: fechas };
  window.SigsoBiblioEspacios = {
    vistas: Object.keys(VISTAS), cargar: cargar, datos: function () { return e_; }, puede: puede,
    pendientes: function (v) { return !puede('revisa') ? 0 : (v === 'ideas' ? e_.ideas.filter(function (i) { return i.estado === 'NUEVA'; }) : e_.comentarios.filter(function (c) { return c.estado === 'NUEVO'; })).length; },
    areas: function () {
      return [['todo', 'capas', 'Todo el material', 'La lista completa, con filtros'], ['comercial', 'maletin', 'Comercial', 'Catálogos, presentaciones y flyers'], puede('publicaciones') ? ['marketing', 'megafono', 'Marketing', 'Calendario, campañas y redes'] : null, ['mascotas', 'corazon', 'Mascotas', 'El personaje de cada empresa y sus stickers'], ['capitulos', 'carpeta', 'Material del podcast', 'Episodios, reels y textos por capítulo'], ['guardados', 'estrella', 'Guardados', 'Lo que dejaste a mano'], ['ideas', 'bombilla', 'Ideas y pedidos', 'Pide lo que falta'], ['opiniones', 'comentario', 'Comentarios', 'Lo que opina el equipo'],
        puede('contactos') ? ['contactos', 'gafete', 'Contactos', 'Quién es quién, con su credencial'] : null, ['fechas', 'calendario', 'Por fecha', 'Año, mes y última modificación']].filter(Boolean);
    },
    html: function (v) {
      if (!e_) { cargar().then(pintar); return U.esqueleto('kpis', 3) + U.esqueleto('tabla', 6); }
      if (e_.error) { var m = e_.error; e_ = null; return vacio('alerta', 'No se pudo cargar', m, boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-bb-recargar' })); }
      return VISTAS[v]();
    },
    idea: function (o) { if (!e_ || e_.error) { cargar().then(function () { if (!e_.error) idea(o); else aviso(e_.error, 'error'); }); return; } idea(o); },
    // biblioteca-admin-v2.js suma sus pantallas aquí (Todo el material, Guardados, Por completar, Papelera).
    sumar: function (v) { Object.keys(v).forEach(function (k) { VISTAS[k] = v[k]; if (SigsoBiblioEspacios.vistas.indexOf(k) === -1) SigsoBiblioEspacios.vistas.push(k); }); },
    util: { cabecera: cabecera, vacio: vacio, gente: gente, recargar: recargar, hacer: hacer, agregarPersona: function (emp) { editarContacto(null, emp); }, filtrarGente: function (falta) { f_.falta = falta; f_.emp = f_.busca = ''; } },
    comentar: comentar, comentariosDe: comentariosDe, equipoDe: equipoDe, permisos: permisos, click: click, entrada: entrada, cambio: cambio
  };
})();
