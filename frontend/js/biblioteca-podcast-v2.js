/**
 * biblioteca-podcast-v2.js — «Material del podcast» en la Biblioteca (27-12-2026).
 *
 * El módulo Podcast sirve para HACER el podcast (invitados, grabación, pasos,
 * testimonios). Esto es lo que queda LISTO PARA PUBLICAR: por capítulo, el
 * episodio completo, sus reels, su portada y sus textos, con sus links.
 *   #/biblioteca/capitulos        el más nuevo
 *   #/biblioteca/capitulos:3      un capítulo
 *
 * El capítulo sale del grupo o del título del material («Capítulo 3 · …»,
 * «cap03»): no hay nada que marcar a mano. Los datos del episodio (YouTube)
 * vienen del módulo Podcast, solo los publicados.
 */
(function () {
  'use strict';
  if (!window.SigsoBiblioCentro || !window.SigsoBiblioEspacios) return;
  var U = UIv2, K = SigsoBiblioCentro.util, Esp = SigsoBiblioEspacios, E = Esp.util;
  var EMP = 'vdc', n_ = 0;

  function numeroDe(p) {
    var r = /\bcap(?:itulo)?\.?\s*0*(\d{1,3})\b/, m = r.exec(K.normal(p.g || '')) || r.exec(K.normal(p.t || ''));
    return m ? Number(m[1]) : 0;
  }
  function material() { return K.piezas().filter(function (p) { return p.e === EMP; }); }
  /** { n: { n, ep, episodio[], reels[], portadas[], textos[], otros[] } }, del más nuevo al primero. */
  function capitulos() {
    var por = {};
    var de = function (n) { return por[n] || (por[n] = { n: n, ep: null, episodio: [], reels: [], portadas: [], textos: [], otros: [], no: [] }); };
    (K.d().episodios || []).forEach(function (e) { de(e.n).ep = e; });
    material().forEach(function (p) {
      var n = numeroDe(p); if (!n) return;
      var c = de(n);
      (p.x === 'NO_PUBLICAR' ? c.no : p.s === 'videos' ? c.episodio : p.f === 'video' ? c.reels : p.s === 'documentos' ? c.textos : p.f === 'imagen' || p.s === 'flyers' ? c.portadas : c.otros).push(p);
    });
    return Object.keys(por).map(function (k) { return por[k]; }).sort(function (a, b) { return b.n - a.n; });
  }
  /** Con quién es: del episodio publicado o, si aún no sale, del nombre del grupo. */
  function invitado(c) {
    if (c.ep && c.ep.invitado) return c.ep.invitado;
    var p = c.reels.concat(c.episodio)[0], s = p ? String(numeroDe({ g: p.g }) ? p.g : p.t) : '';
    return s.indexOf('·') !== -1 ? s.split('·').slice(1).join('·').replace(/\(.*\)/, '').trim() : '';
  }
  function anterior(p) { return /versi[oó]n anterior/i.test(p.t); }
  function mini(c) {
    return c.ep ? '<img src="https://i.ytimg.com/vi/' + encodeURIComponent(c.ep.yt) + '/mqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<b>' + c.n + '</b>';
  }
  function linkYt(e) { return 'https://www.youtube.com/watch?v=' + e.yt; }
  function tieneModulo() { return !!(window.SigsoShell && SigsoShell.tieneModulo && SigsoShell.tieneModulo('podcast')); }
  function bloque(titulo, lista, llave, vacio) {
    if (!lista.length && !(vacio && K.admin())) return '';
    return '<section class="bc-bloque"><h2>' + U.esc(titulo) + (lista.length ? ' <small class="bc-cap__n">' + lista.length + '</small>' : '') + '</h2>' +
      (lista.length ? K.rejilla(lista, llave) : '<p class="bc-cap__falta">' + U.ico('info', 14) + U.esc(vacio) + '</p>') + '</section>';
  }
  function detalle(c) {
    var e = c.ep, ll = 'cap' + c.n + '-', vig = c.episodio.filter(function (p) { return !anterior(p); }), viejas = c.episodio.filter(anterior), quien = invitado(c);
    return '<article class="bc-cap" aria-label="Capítulo ' + c.n + '"><header class="bc-cap__cab"><span class="bc-cap__img">' + mini(c) + '</span><div><p class="bc-cap__et">Capítulo ' + c.n + (e ? ' · ' + U.esc(K.fechaTexto(e.fecha)) + (e.duracion ? ' · ' + U.esc(e.duracion) : '') : '') + '</p>' +
        '<h2>' + U.esc(quien || 'Capítulo ' + c.n) + '</h2>' + (e ? '<p>' + U.esc(e.titulo) + '</p>' + (e.cargo ? '<p class="bc-cap__cargo">' + U.esc(e.cargo + (e.empresa ? ', ' + e.empresa : '')) + '</p>' : '') : '<p>Todavía no aparece publicado en YouTube.</p>') +
        (e ? '<div class="bc-cap__acc"><a class="sx2-boton sx2-boton--primario" href="' + linkYt(e) + '" target="_blank" rel="noopener">' + U.ico('enlace', 15) + '<span>Ver en YouTube</span></a>' + U.boton({ texto: 'Copiar link', icono: 'copiar', clase: 'js-cap-copiar', datos: { l: linkYt(e) } }) + '</div>' : '') + '</div></header>' +
      bloque('Episodio completo', vig, ll + 'ep', 'Falta el archivo del episodio en Drive' + (e ? '; por ahora solo está en YouTube.' : '.')) +
      bloque('Portada', c.portadas, ll + 'po', 'Falta la portada.') +
      bloque('Textos para publicar', c.textos, ll + 'te', 'Faltan los textos.') +
      bloque('Reels para redes', c.reels, ll + 're', 'Todavía no hay reels de este capítulo.') +
      bloque('Más material', c.otros, ll + 'ot') +
      (viejas.length ? '<details class="bc-cap__viejas"><summary>' + (viejas.length === 1 ? 'Una versión anterior del episodio' : viejas.length + ' versiones anteriores del episodio') + '</summary>' + K.rejilla(viejas, ll + 'vi') + '</details>' : '') +
      (c.no.length ? '<details class="bc-cap__viejas"><summary>' + K.plural(c.no.length, 'material', 'materiales') + ' que no se debe publicar</summary>' + K.rejilla(c.no, ll + 'no') + '</details>' : '') + '</article>';
  }
  function vista() {
    var l = capitulos(), c = l.filter(function (x) { return x.n === n_; })[0] || l[0], general = material().filter(function (p) { return !numeroDe(p); });
    var acc = (K.admin() ? U.boton({ texto: 'Agregar material', icono: 'nueva', clase: 'js-cap-nueva', datos: { g: c ? 'Capítulo ' + c.n + (invitado(c) ? ' · ' + invitado(c) : '') : 'Capítulo 1' } }) : '');
    return E.cabecera('Material del podcast', 'Lo que se publica de cada capítulo.', acc, 'capitulos') +
      (tieneModulo() ? '<aside class="bc-cap__otro">' + U.ico('megafono', 18) + '<p><b>¿Buscas invitados, grabaciones o testimonios?</b> Eso se lleva en el módulo Podcast. Aquí está lo que se publica.</p>' + U.boton({ texto: 'Ir al módulo Podcast', icono: 'derecha', sm: true, clase: 'js-bc-modulo', datos: { m: 'podcast' } }) + '</aside>' : '') +
      (l.length ? '<nav class="bc-caps" aria-label="Capítulos">' + l.map(function (x) {
        var n = x.episodio.length + x.reels.length + x.portadas.length + x.textos.length + x.otros.length;
        return '<a class="bc-caps__i' + (x === c ? ' es-activo' : '') + '" href="' + K.hrefDe('capitulos:' + x.n) + '" data-bcir="capitulos:' + x.n + '"' + (x === c ? ' aria-current="page"' : '') + '><span class="bc-caps__img">' + mini(x) + '</span><span><small>Capítulo ' + x.n + '</small><b>' + U.esc(invitado(x) || 'Por definir') + '</b><small>' + K.plural(n, 'material', 'materiales') + '</small></span></a>';
      }).join('') + '</nav>' + detalle(c) : E.vacio('megafono', 'Todavía no hay capítulos', 'Al agregar material de «Vida de Contratistas» con «Capítulo 1» en su grupo o en su título, aparece aquí.')) +
      (general.length ? '<section class="bc-bloque"><h2>Para cualquier capítulo</h2><p class="bc-bloque__sub">Logos, stickers y lo demás de Vida de Contratistas.</p>' + K.rejilla(general, 'cap-gen') + '</section>' : '');
  }
  Esp.sumar({ capitulos: vista });
  window.SigsoBiblioPodcast = {
    enfocar: function (n) { n_ = Number(n) || 0; }, ruta: function () { return n_ ? String(n_) : ''; },
    hay: function () { return !!K.d() && !K.d().error && material().length > 0; },
    click: function (t) {
      var x = t.closest('.js-cap-copiar');
      if (x) { K.copiar(x.getAttribute('data-l'), 'Link copiado.'); return true; }
      return false;
    }
  };
})();
