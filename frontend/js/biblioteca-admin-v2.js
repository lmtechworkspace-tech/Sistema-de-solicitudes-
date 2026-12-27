/**
 * biblioteca-admin-v2.js — recorrer y administrar la Biblioteca (27-12-2026):
 *
 *   todo         todo el material de todas las empresas, con filtros
 *   guardados    lo que cada persona dejó a mano
 *   completar    qué le falta a cada empresa, al material y a las personas, con el botón que lo arregla
 *   papelera     lo quitado: recuperar o borrar para siempre
 *
 * Y lo que se usa dentro de las demás pantallas: el menú de cada material, elegir varios para cambiarlos
 * juntos, la información de cada apartado, las mascotas y las personas en lista.
 * Servidor: backend/logica/bibliotecaAdmin.js, que decide quién puede.
 */
(function () {
  'use strict';

  var U = UIv2, Centro = SigsoBiblioCentro, K = Centro.util, Esp = SigsoBiblioEspacios, E = Esp.util;
  var sel_ = { on: false, ids: {} }, donde_ = '', pap_ = null, papTipo_ = '', menu_ = null, espera_ = null;
  var f_ = { q: '', emp: '', sec: '', f: '', ano: '', est: '', orden: 'nuevo' };

  function admin() { return K.admin(); }
  function api(a, d) { return K.ctx().api(a, d); }
  function aviso(t, tipo) { K.ctx().aviso(t, tipo); }
  function boton(o) { return U.boton(o); }
  function elegidos() { return Object.keys(sel_.ids); }
  /** Guarda y, si salió bien, vuelve a leer todo. */
  function hacer(accion, datos, texto) {
    return api(accion, datos).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return false; }
      if (texto) aviso(texto);
      K.ctx().recargar(); return r.data || true;
    });
  }

  // --- Guardados --------------------------------------------------------------------------------
  function guardado(id) { return (K.d().guardados || []).indexOf(id) !== -1; }
  function guardar(id) {
    return api('marcarGuardadoBiblioteca', { pieza_id: id }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return guardado(id); }
      var g = K.d().guardados = (K.d().guardados || []).filter(function (x) { return x !== id; }), si = r.data.guardado;
      if (si) g.push(id);
      [].forEach.call(document.querySelectorAll('#biblioteca-v2 [data-bc="' + CSS.escape(id) + '"] .js-ba-guardar'), function (b) { pintarEstrella(b, si); });
      aviso(si ? 'Guardado. Lo encuentras en «Guardados».' : 'Ya no está en tus guardados.');
      return si;
    });
  }
  function pintarEstrella(b, si) { b.setAttribute('aria-pressed', String(si)); b.title = si ? 'Quitar de tus guardados' : 'Guardar para después'; }
  function estrella(p) {
    var si = guardado(p.id);
    return '<button type="button" class="bc-mini js-ba-guardar" aria-pressed="' + si + '" title="' + (si ? 'Quitar de tus guardados' : 'Guardar para después') + '" aria-label="Guardar ' + U.esc(p.t) + '">' + U.ico('estrella', 16) + '</button>';
  }
  function guardados() {
    var ids = K.d().guardados || [], l = K.piezas().filter(function (p) { return ids.indexOf(p.id) !== -1; }).sort(function (a, b) { return ids.indexOf(b.id) - ids.indexOf(a.id); });
    return E.cabecera('Guardados', 'Lo que dejaste a mano para usarlo después. Solo tú ves esta lista.', '') +
      (l.length ? K.rejilla(l, 'guardados', true) : E.vacio('estrella', 'Todavía no guardas nada', 'Toca la estrella de cualquier material y quedará aquí.', boton({ texto: 'Ver todo el material', variante: 'primario', clase: 'js-ba-todo' })));
  }

  // --- El menú de cada material --------------------------------------------------------------------
  function acciones(p) {
    return '<div class="bc-pieza__acc">' + estrella(p) + (admin() ? '<button type="button" class="bc-mini js-ba-menu" aria-haspopup="menu" title="Más acciones" aria-label="Acciones de ' + U.esc(p.t) + '">' + U.ico('mas', 16) + '</button>' : '') + '</div>' +
      '<span class="bc-pieza__sel" aria-hidden="true">' + U.ico('check', 16) + '</span>';
  }
  function cerrarMenu(foco) { if (!menu_) return; var m = menu_; menu_ = null; m.el.remove(); document.removeEventListener('pointerdown', m.fuera, true); document.removeEventListener('keydown', m.tecla, true); window.removeEventListener('scroll', m.mueve, true); if (foco && document.contains(m.btn)) m.btn.focus(); }
  function menu(btn, ops) {
    var mismo = menu_ && menu_.btn === btn; cerrarMenu(); if (mismo) return;
    var el = document.createElement('div'); el.className = 'sx2 bc-menu'; el.setAttribute('role', 'menu');
    el.innerHTML = ops.map(function (o, i) { return o ? '<button type="button" role="menuitem" data-i="' + i + '"' + (o[3] ? ' class="es-peligro"' : '') + '>' + U.ico(o[1], 16) + U.esc(o[0]) + '</button>' : '<hr />'; }).join('');
    document.body.appendChild(el);
    var r = btn.getBoundingClientRect(), h = el.offsetHeight, w = el.offsetWidth;
    el.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    el.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
    var b = [].slice.call(el.querySelectorAll('button'));
    menu_ = { el: el, btn: btn, mueve: function () { cerrarMenu(); }, fuera: function (ev) { if (!el.contains(ev.target) && !btn.contains(ev.target)) cerrarMenu(); },
      tecla: function (ev) {
        if (ev.key === 'Escape') { ev.stopPropagation(); cerrarMenu(true); return; }
        if (ev.key === 'Tab') { cerrarMenu(true); return; }
        var n = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0; if (!n) return;
        ev.preventDefault(); b[(b.indexOf(document.activeElement) + n + b.length) % b.length].focus();
      } };
    el.addEventListener('click', function (ev) { var x = ev.target.closest('[data-i]'); if (!x) return; var o = ops[x.getAttribute('data-i')]; cerrarMenu(true); o[2](); });
    document.addEventListener('pointerdown', menu_.fuera, true); document.addEventListener('keydown', menu_.tecla, true); window.addEventListener('scroll', menu_.mueve, true);
    b[0].focus({ preventScroll: true });
  }
  function menuPieza(btn, p) {
    menu(btn, [['Editar', 'editar', function () { Centro.editar(p); }], ['Mover o cambiar', 'derivar', function () { cambiar([p.id]); }], ['Poner primero', 'arriba', function () { hacer('cambiarPiezasBiblioteca', { ids: [p.id], primero: true }, 'Ahora sale primero en su sección.'); }],
      ['Preparar envío', 'correo', function () { enviar([p.id]); }], ['Copiar link', 'copiar', function () { K.copiar(p.l, 'Link copiado.'); }], ['Elegir varios', 'check', function () { elegir(p.id); }], null, ['Quitar', 'basura', function () { quitar([p.id], p.t); }, true]]);
  }
  function quitar(ids, titulo) {
    return U.confirmar({ titulo: ids.length === 1 ? '¿Quitar «' + titulo + '» de la Biblioteca?' : '¿Quitar ' + ids.length + ' materiales de la Biblioteca?', texto: 'Queda en la papelera por si hace falta. En Drive no se borra nada.', boton: 'Quitar', peligro: true }).then(function (si) {
      if (!si) return false;
      return hacer('cambiarPiezasBiblioteca', { ids: ids, retirar: true }, ids.length === 1 ? 'Quitado. Está en la papelera.' : ids.length + ' materiales quitados. Están en la papelera.').then(function (r) { if (r) soltar(); return r; });
    });
  }
  function quitarEmpresa(e) {
    return U.confirmar({ titulo: '¿Quitar ' + e.nombre + ' de la Biblioteca?', texto: 'Solo se puede si ya no tiene material ni personas. Queda en la papelera.', boton: 'Quitar', peligro: true }).then(function (si) {
      return si ? hacer('retirarEmpresaBiblioteca', { empresa_id: e.empresa_id }, 'Empresa quitada.').then(function (r) { if (r) { K.ctx().ir('centro'); K.ctx().recargar(); } return r; }) : false; });
  }

  // --- Elegir varios ------------------------------------------------------------------------------------
  function soltar() { sel_ = { on: false, ids: {} }; }
  function elegir(id) { f_.vista = ''; sel_.on = true; if (id) sel_.ids[id] = 1; K.ctx().pintar(); }
  function visibles() { return [].map.call(document.querySelectorAll('#biblioteca-v2 .bc-pieza[data-bc]'), function (x) { return x.getAttribute('data-bc'); }); }
  function botonElegir() { return K.piezas().length ? boton({ texto: sel_.on ? 'Dejar de elegir' : 'Elegir varios', icono: 'check', sm: true, clase: 'js-ba-elegir' }) : ''; }
  function barra() {
    if (!sel_.on) return '';
    var n = elegidos().length;
    return '<div class="bc-sel" role="region" aria-label="Materiales elegidos"><b aria-live="polite">' + (n ? K.plural(n, 'elegido', 'elegidos') : admin() ? 'Toca los materiales que quieras enviar o cambiar' : 'Toca los materiales que quieras enviar') + '</b>' + boton({ texto: 'Elegir todos', sm: true, variante: 'fantasma', clase: 'js-ba-todos' }) + boton({ texto: 'Preparar envío', icono: 'correo', sm: true, clase: 'js-ba-enviar', deshabilitado: !n }) +
      (admin() ? boton({ texto: 'Mover o cambiar', icono: 'derivar', sm: true, clase: 'js-ba-cambiar', deshabilitado: !n }) + boton({ texto: 'Quitar', icono: 'basura', sm: true, clase: 'js-ba-quitar', deshabilitado: !n }) : '') + boton({ texto: 'Listo', sm: true, variante: 'primario', clase: 'js-ba-elegir' }) + '</div>';
  }
  function refrescarBarra() {
    [].forEach.call(document.querySelectorAll('#biblioteca-v2 .bc-pieza[data-bc]'), function (x) { x.classList.toggle('es-elegida', !!sel_.ids[x.getAttribute('data-bc')]); });
    var b = document.querySelector('#biblioteca-v2 .bc-sel'); if (b) b.outerHTML = barra();
  }
  function cambiar(ids) {
    var d = K.d(), piezas = ids.map(K.buscarPieza).filter(Boolean), uno = piezas.length === 1 ? piezas[0] : null, emp = piezas[0] && piezas.every(function (p) { return p.e === piezas[0].e; }) ? piezas[0].e : '';
    var ops = function (n, l) { return '<select class="sx2-input" name="' + n + '">' + K.ops(l, '', 'Como está') + '</select>'; };
    var ramas = function (id) { var e = K.empresa(id); return e && e.ramas.length ? '<option value="">Como está</option><option value="-">Todas</option>' + K.ops(e.ramas.map(function (r) { return [r.id, r.nombre]; }), '') : '<option value="">No tiene versiones</option>'; };
    var grupos = function (id) { var g = {}; d.piezas.forEach(function (p) { if ((!id || p.e === id) && p.g) g[p.g] = 1; }); return Object.keys(g).map(function (k) { return '<option value="' + U.esc(k) + '"></option>'; }).join(''); };
    U.formulario({ titulo: uno ? 'Mover o cambiar' : 'Cambiar ' + piezas.length + ' materiales', subtitulo: '<span class="sx2-tenue">' + U.esc(uno ? uno.t : 'Lo que dejes «Como está» no se toca.') + '</span>', boton: 'Aplicar',
      aviso: function (r) { return K.plural(r.data.cambiadas, 'material cambiado', 'materiales cambiados') + '.'; },
      campos: U.campo('Empresa', ops('empresa_id', d.empresas.map(function (e) { return [e.empresa_id, e.nombre]; }))) + U.campo('Sección', ops('seccion', d.secciones)) +
        U.campo('Grupo', '<input class="sx2-input" name="grupo" maxlength="80" list="ba-grupos" placeholder="Como está" /><datalist id="ba-grupos">' + grupos(emp) + '</datalist>', 'Elige uno que exista o escribe uno nuevo.') +
        U.campo('Versión', '<select class="sx2-input" name="rama">' + ramas(emp) + '</select>') + U.campo('Quién lo ve', ops('acceso', d.accesos)) + U.campo('Estado', ops('estado', d.estados)) + U.campo('En Drive', ops('privado', [['no', 'Abierto con el enlace'], ['si', 'Cerrado: solo la cuenta de soporte']])) +
        U.campo('De qué trata', '<textarea class="sx2-input" name="detalle" rows="2" maxlength="400" placeholder="Como está"></textarea>', piezas.length > 1 ? 'La misma descripción para todos.' : ''),
      alMontar: function (form) { form.empresa_id.addEventListener('change', function () { var id = form.empresa_id.value || emp; form.rama.innerHTML = ramas(id); form.querySelector('#ba-grupos').innerHTML = grupos(id); }); },
      enviar: function (v) {
        var c = {}; ['empresa_id', 'seccion', 'grupo', 'acceso', 'estado', 'detalle'].forEach(function (k) { if (v[k]) c[k] = v[k]; });
        if (v.rama) c.rama = v.rama === '-' ? '' : v.rama; if (v.privado) c.privado = v.privado === 'si';
        return api('cambiarPiezasBiblioteca', { ids: ids, cambios: c });
      },
      listo: function () { soltar(); K.ctx().recargar(); } });
  }

  // --- Preparar un envío ------------------------------------------------------------------------------------
  /** Un mensaje con los links elegidos, listo para WhatsApp o correo. Lo manda la persona, no SIGSO. */
  function enviar(ids) {
    var l = ids.map(K.buscarPieza).filter(Boolean), van = l.filter(function (p) { return !p.p && p.x !== 'NO_PUBLICAR'; }), no = l.filter(function (p) { return van.indexOf(p) === -1; });
    var dentro = van.filter(function (p) { return p.i || p.s === 'documentos' || p.s === 'capacitacion' || p.x === 'REVISAR'; });
    if (!van.length) { aviso('Lo elegido no se puede enviar: está cerrado en Drive o marcado «No publicar».', 'error'); return; }
    var nombres = function (x) { return x.slice(0, 4).map(function (p) { return '«' + p.t + '»'; }).join(', ') + (x.length > 4 ? ' y ' + (x.length - 4) + ' más' : ''); };
    var texto = function (para) {
      var es = van.map(function (p) { return (K.empresa(p.e) || {}).nombre; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }), junta = es.length > 1 ? es.slice(0, -1).join(', ') + ' y ' + es[es.length - 1] : es[0];
      return 'Hola' + (para ? ' ' + para : '') + ', te comparto ' + (van.length === 1 ? 'este material' : 'el material') + ' de ' + junta + ':\n\n' + van.map(function (p) { return p.t + (p.d ? '\n' + p.d : '') + '\n' + p.l; }).join('\n\n') + '\n\nCualquier duda, me escribes.';
    };
    var d = U.drawer({ titulo: 'Preparar envío', subtitulo: '<span class="sx2-tenue">' + K.plural(van.length, 'material', 'materiales') + '</span>',
      cuerpo: '<div class="bc-ficha">' + (no.length ? '<p class="bc-nota">' + (no.length === 1 ? 'Quedó fuera ' : 'Quedaron fuera ') + U.esc(nombres(no)) + ': cerrado en Drive o marcado «No publicar».</p>' : '') +
        (dentro.length ? '<p class="bc-nota bc-nota--ojo"><b>Revisa antes de mandar a un cliente.</b> ' + U.esc(nombres(dentro)) + (dentro.length === 1 ? ' es' : ' son') + ' de uso interno o está por revisar.</p>' : '') +
        U.campo('Para', '<input class="sx2-input js-bae-para" maxlength="60" placeholder="Nombre de la persona" />') + U.campo('Mensaje', '<textarea class="sx2-input js-bae-txt" rows="14">' + U.esc(texto('')) + '</textarea>', 'Puedes cambiarlo antes de enviarlo.') + '</div>',
      pie: boton({ texto: 'Copiar', icono: 'copiar', clase: 'js-bae-copiar' }) + '<span style="flex:1"></span>' + boton({ texto: 'Correo', icono: 'correo', clase: 'js-bae-correo' }) + boton({ texto: 'WhatsApp', icono: 'comentario', variante: 'primario', clase: 'js-bae-wa' }) });
    var t = d.el.querySelector('.js-bae-txt'), propio = false;
    t.addEventListener('input', function () { propio = true; });
    d.el.querySelector('.js-bae-para').addEventListener('input', function (ev) { var n = ev.target.value.trim(); if (!propio) t.value = texto(n); else t.value = t.value.replace(/^Hola[^,\n]*,/, function () { return 'Hola' + (n ? ' ' + n : '') + ','; }); });
    var abre = function (url) { if (url.length > 7500) { K.copiar(t.value, 'El mensaje es muy largo para abrirlo directo: quedó copiado, pégalo tú.'); return; } window.open(url, '_blank', 'noopener'); };
    d.el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-bae-copiar')) K.copiar(t.value, 'Mensaje copiado.');
      else if (ev.target.closest('.js-bae-wa')) abre('https://wa.me/?text=' + encodeURIComponent(t.value));
      else if (ev.target.closest('.js-bae-correo')) { var es = K.empresa(van[0].e) || {}, url = 'mailto:?subject=' + encodeURIComponent('Material de ' + es.nombre) + '&body=' + encodeURIComponent(t.value.replace(/\n/g, '\r\n')); if (url.length > 1900) K.copiar(t.value, 'El mensaje es muy largo para abrir el correo: quedó copiado, pégalo tú.'); else location.href = url; }
    });
  }

  // --- La información de cada apartado ---------------------------------------------------------------------
  function tira(i, llave, extra) {
    var c = [['cuando', 'Cuándo usarlo', 'reloj'], ['cuidado', 'Ten en cuenta', 'info'], ['responsable', 'Quién lo mantiene', 'persona']].filter(function (x) { return i[x[0]]; });
    if (!c.length && !admin()) return '';
    return '<div class="bc-info">' + c.map(function (x) { return '<div><h3>' + U.ico(x[2], 15) + x[1] + '</h3><p>' + U.esc(i[x[0]]) + '</p></div>'; }).join('') +
      (admin() ? '<button type="button" class="sx2-enlace js-ba-info" data-k="' + U.esc(llave) + '"' + (extra || '') + '>' + U.ico('editar', 14) + (c.length ? 'Editar información' : 'Agregar información') + '</button>' : '') + '</div>';
  }
  function claves(e, s, g) { var k = e.empresa_id + ':' + s; return (g ? ['gru:' + k + ':' + g.id] : []).concat(['emp:' + k, 'sec:' + s]); }
  function info(e, s, g) { var c = claves(e, s, g); return tira(K.infoDe(c), c.join('|'), g ? ' data-n="' + U.esc(g.nombre) + '"' : ''); }
  function infoArea(a) { return tira(K.infoDe(['area:' + a]), 'area:' + a); }
  function editarInfo(btn) {
    var ks = btn.getAttribute('data-k').split('|'), grupo = btn.getAttribute('data-n'), p = ks[0].split(':'), i = K.infoDe(ks), e = K.empresa(p[1]), sec = p[0] === 'gru' || p[0] === 'emp' ? K.nombreDe(K.d().secciones, p[2]) : '';
    var fijo = grupo && K.piezas().some(function (x) { return x.video && x.e === p[1] && x.s === p[2] && K.slug(x.g) === p[3]; });
    if (grupo && !i.de_que) i.de_que = K.queEs(grupo, p[2]);
    var ta = function (n, max, ph) { return '<textarea class="sx2-input" name="' + n + '" rows="3" maxlength="' + max + '" placeholder="' + ph + '">' + U.esc(i[n] || '') + '</textarea>'; };
    var nombres = { gru: 'Solo «' + grupo + '»', emp: sec + ' de ' + (e ? e.nombre : ''), sec: sec + ' de todas las empresas' };
    U.formulario({ titulo: 'Información del apartado', aviso: 'Información guardada.',
      campos: (ks.length > 1 ? U.campo('Vale para', '<select class="sx2-input js-ba-vale" name="apartado_id">' + K.ops(ks.map(function (k) { return [k, nombres[k.split(':')[0]]]; }), ks[0]) + '</select>') : '<input type="hidden" name="apartado_id" value="' + U.esc(ks[0]) + '" />') +
        (grupo ? '<div class="js-ba-nombre">' + (fijo ? '<p class="bc-nota">El nombre de este grupo viene de los videos con código y no se cambia aquí.</p>' : U.campo('Nombre del grupo', '<input class="sx2-input" name="nombre" required maxlength="80" value="' + U.esc(grupo) + '" />', 'Si escribes el nombre de otro grupo de la sección, se juntan.')) + '</div>' : '') +
        U.campo('Qué hay aquí', ta('de_que', 400, 'En una frase')) + U.campo('Cuándo usarlo', ta('cuando', 400, 'En qué momento sirve')) + U.campo('Ten en cuenta', ta('cuidado', 400, 'Qué revisar o evitar')) +
        U.campo('Quién lo mantiene', '<input class="sx2-input" name="responsable" maxlength="120" placeholder="Persona o área" value="' + U.esc(i.responsable || '') + '" />'),
      alMontar: function (form) { var v = form.querySelector('.js-ba-vale'), n = form.querySelector('.js-ba-nombre'); if (v && n) v.addEventListener('change', function () { n.hidden = v.value.indexOf('gru:') !== 0; }); },
      enviar: function (v) { if (v.apartado_id.indexOf('gru:') !== 0) delete v.nombre; return api('guardarApartadoBiblioteca', v); },
      listo: function (r) { var id = r.data.apartado_id; if (id.indexOf('gru:') === 0 && id !== ks[0]) K.ctx().ir('empresa:' + id.slice(4)); K.ctx().recargar(); } /* ir antes: cambiar de pantalla descarta la lectura en curso */ });
  }

  // --- Mascotas -----------------------------------------------------------------------------------------------
  function editarMascota(m) {
    var nueva = !m; m = m || { empresas: [], redes: [], color: '#4a5568' };
    var inp = function (n, v, x) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v || '') + '"' + (x || '') + ' />'; }, red = function (r) { return (m.redes.filter(function (x) { return x.red === r; })[0] || {}).url; };
    U.formulario({ titulo: nueva ? 'Agregar mascota' : 'Editar a ' + m.nombre, aviso: 'Mascota guardada.',
      campos: U.campo('Nombre', inp('nombre', m.nombre, ' required maxlength="60"')) + U.campo('Qué es', inp('que', m.que, ' maxlength="80" placeholder="El rinoceronte"')) + U.campo('Quién es', '<textarea class="sx2-input" name="descripcion" rows="3" maxlength="400">' + U.esc(m.descripcion || '') + '</textarea>') +
        U.campo('Imagen', inp('imagen', m.imagen, ' required placeholder="https://drive.google.com/…"'), 'Link de un PNG sin fondo en Drive, abierto para quien tenga el enlace.') + U.campo('Color de fondo', '<input class="sx2-input bc-color" type="color" name="color" value="' + U.esc(m.color) + '" />') +
        '<fieldset class="bc-fredes"><legend>A qué empresas acompaña</legend><div class="bc-marcas">' + K.empresas().map(function (e) { return '<label><input type="checkbox" name="emp" value="' + U.esc(e.empresa_id) + '"' + (m.empresas.indexOf(e.empresa_id) !== -1 ? ' checked' : '') + ' /><span>' + U.esc(e.nombre) + '</span></label>'; }).join('') + '</div></fieldset>' +
        U.campo('Instagram', inp('instagram', red('instagram'), ' placeholder="https://…"')) + U.campo('TikTok', inp('tiktok', red('tiktok'), ' placeholder="https://…"')) +
        (nueva ? '' : '<p><button type="button" class="sx2-enlace bc-retirar js-ba-qmas">' + U.ico('basura', 14) + ' Quitar esta mascota</button></p>'),
      alMontar: function (form, d) { var q = form.querySelector('.js-ba-qmas'); if (q) q.addEventListener('click', function () { U.confirmar({ titulo: '¿Quitar a ' + m.nombre + '?', texto: 'Sus stickers y su material se quedan. Puedes recuperarla en la papelera.', boton: 'Quitar', peligro: true }).then(function (si) { if (si) hacer('guardarMascotaBiblioteca', { mascota_id: m.id, retirar: true }, 'Mascota quitada.').then(function (r) { if (r) d.cerrar(); }); }); }); },
      enviar: function (v, form) { delete v.emp; v.empresas = [].map.call(form.querySelectorAll('[name=emp]:checked'), function (x) { return x.value; }); if (!nueva) v.mascota_id = m.id; return api('guardarMascotaBiblioteca', v); },
      listo: function () { K.ctx().recargar(); } });
  }

  // --- Personas en lista ------------------------------------------------------------------------------------------
  /** De Excel llega con tabulaciones; escrita a mano, con punto y coma. Cada dato se reconoce por su forma. */
  function leerLista(t) {
    return t.split(/\r?\n/).map(function (l) {
      var c = l.split(/\t|;/).map(function (x) { return x.trim(); }), r = { nombre: '', cargo: '', area: '', correo: '', telefono: '' }, libres = [];
      c.forEach(function (x) { if (!x) return; if (/@/.test(x) && !r.correo) r.correo = x; else if (/^[+\d][\d\s()-]{6,}$/.test(x) && !r.telefono) r.telefono = x; else libres.push(x); });
      r.nombre = libres[0] || ''; r.cargo = libres[1] || ''; r.area = libres[2] || '';
      return r;
    }).filter(function (r) { return r.nombre && !(/^nombres?\b/i.test(r.nombre) && !r.correo); });
  }
  function pegarLista() {
    U.formulario({ titulo: 'Agregar varias personas', ancho: true, boton: 'Agregar',
      aviso: function (r) { var d = r.data; return K.plural(d.nuevos, 'persona agregada', 'personas agregadas') + (d.respetados ? '. ' + d.respetados + ' ya estaban o se habían quitado' : '') + (d.con_error ? '. Sin agregar: ' + d.errores.map(function (e) { return e.titulo + ' (' + e.motivo + ')'; }).slice(0, 3).join(', ') : '') + '.'; },
      campos: U.campo('Empresa', '<select class="sx2-input" name="empresa_id" required>' + K.ops(K.empresas().map(function (e) { return [e.empresa_id, e.nombre]; }), '', 'Elige…') + '</select>') +
        U.campo('Lista', '<textarea class="sx2-input" name="lista" rows="9" required placeholder="Ana Pérez; Contadora; Contabilidad; ana@empresa.cl; +56 9 1234 5678"></textarea>', 'Copia las celdas de Excel y pégalas: nombre, cargo, área, correo y teléfono. Una persona por línea.') + '<div class="js-ba-vista" aria-live="polite"></div>',
      alMontar: function (form) { form.lista.addEventListener('input', function () { var l = leerLista(form.lista.value); form.querySelector('.js-ba-vista').innerHTML = l.length ? '<p class="bc-nota"><b>' + K.plural(l.length, 'persona', 'personas') + '.</b> La primera: ' + U.esc([l[0].nombre, l[0].cargo || 'sin cargo', l[0].area, l[0].correo || 'sin correo', l[0].telefono].filter(Boolean).join(', ')) + '</p>' : ''; }); },
      preparar: function (v) { var l = leerLista(v.lista); if (!v.empresa_id) return 'Elige la empresa.'; if (!l.length) return 'Pega al menos una persona.'; return { contactos: l.map(function (x) { x.empresa_id = v.empresa_id; return x; }) }; },
      enviar: function (v) { return api('importarContactosBiblioteca', v); }, listo: E.recargar });
  }
  function bajar(nombre, filas) {
    var celda = function (v) { v = String(v || ''); if (/^[=@\-]/.test(v) || (/^\+/.test(v) && !/^\+[\d\s()-]+$/.test(v))) v = "'" + v; return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + filas.map(function (f) { return f.map(celda).join(';'); }).join('\r\n')], { type: 'text/csv' })); a.download = nombre; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function escribir() {
    var c = E.gente().map(function (x) { return x.correo; }).filter(Boolean), url = 'mailto:?bcc=' + encodeURIComponent(c.join(','));
    if (url.length > 1900) { K.copiar(c.join('; '), 'Son muchos para abrir el correo de una vez: quedaron copiados. Pégalos en copia oculta (CCO).'); return; }
    location.href = url;
  }

  // --- Todo el material --------------------------------------------------------------------------------------------
  function filtrado() {
    var w = K.normal(f_.q).split(/\s+/).filter(Boolean);
    var l = K.piezas().filter(function (p) {
      return (!f_.emp || p.e === f_.emp) && (!f_.sec || p.s === f_.sec) && (!f_.f || p.f === f_.f) && (!f_.ano || K.reciente(p).slice(0, 4) === f_.ano) &&
        (!f_.est || (f_.est === 'cerrada' ? p.p : f_.est === 'sintexto' ? !p.d && !p.video && p.f !== 'dia' : p.x === f_.est)) && K.coincide(p, w); });
    var nom = function (p) { return (K.empresa(p.e) || {}).nombre || ''; };
    return l.sort(f_.orden === 'nombre' ? function (a, b) { return a.t.localeCompare(b.t, 'es', { numeric: true }); } : f_.orden === 'empresa' ? function (a, b) { return nom(a).localeCompare(nom(b)) || a.s.localeCompare(b.s) || a.t.localeCompare(b.t, 'es', { numeric: true }); } : function (a, b) { return K.reciente(b).localeCompare(K.reciente(a)); });
  }
  // --- Completar en lista: nombre y descripción se escriben ahí mismo y se guardan al salir del campo ---
  var LARGO = 40;
  function fila(p) {
    var e = K.empresa(p.e) || {}, fijo = p.video || !admin();
    return '<li class="bc-fila" data-bc="' + U.esc(p.id) + '"><button type="button" class="bc-fila__tapa js-bc-abrir" aria-label="Ver ' + U.esc(p.t) + '" style="' + K.vars(e) + '">' + K.caratula(p, true) + '</button><div class="bc-fila__c">' +
      (fijo ? '<b>' + U.esc(p.t) + '</b><p>' + U.esc(p.d || K.queEs(p.g || '', p.s)) + '</p>' :
        '<input class="sx2-input js-ba-celda" data-c="titulo" maxlength="160" aria-label="Nombre" value="' + U.esc(p.t) + '" /><input class="sx2-input js-ba-celda" data-c="detalle" maxlength="400" aria-label="De qué trata ' + U.esc(p.t) + '" placeholder="De qué trata, en una frase" value="' + U.esc(p.d || '') + '" />') +
      '<small>' + U.esc([e.nombre, K.nombreDe(K.d().secciones, p.s), p.g, K.fechaTexto(K.reciente(p))].filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(' · ')) + '</small></div><span class="bc-fila__ok" role="status"></span></li>';
  }
  function lista(l) {
    var tope = f_.tope || LARGO;
    return '<ul class="bc-filas">' + l.slice(0, tope).map(fila).join('') + '</ul>' + (l.length > tope ? '<button type="button" class="bc-mas js-ba-mas">Ver más <small>quedan ' + K.num(l.length - tope) + '</small>' + U.ico('abajo', 14) + '</button>' : '');
  }
  function guardarCelda(c) {
    var li = c.closest('.bc-fila'), p = K.buscarPieza(li.getAttribute('data-bc')), k = c.getAttribute('data-c'), corto = k === 'titulo' ? 't' : 'd', v = c.value.trim(), ok = li.querySelector('.bc-fila__ok'), cambios = {};
    if (!p || v === (p[corto] || '')) return;
    if (k === 'titulo' && !v) { c.value = p.t; aviso('El nombre no puede quedar vacío.', 'error'); return; }
    cambios[k] = v; ok.textContent = 'Guardando…';
    api('cambiarPiezasBiblioteca', { ids: [p.id], cambios: cambios }).then(function (r) {
      if (r && r.ok) { p[corto] = v; ok.innerHTML = U.ico('check', 16) + 'Guardado'; } else { ok.textContent = 'Sin guardar'; aviso((r && r.message) || 'No se pudo guardar.', 'error'); }
    });
  }
  function cuerpoTodo() {
    var l = filtrado(), hay = f_.q || f_.emp || f_.sec || f_.f || f_.ano || f_.est;
    return '<p class="bc-cuenta" role="status">' + K.plural(l.length, 'material', 'materiales') + (hay ? '<button type="button" class="sx2-enlace js-ba-limpiar">Quitar filtros</button>' : '') + '</p>' + (l.length && f_.vista === 'lista' ? lista(l) : l.length ? K.rejilla(l, 'todo' + JSON.stringify(f_), true) : E.vacio('lupa', 'Nada con esos filtros', 'Quita alguno o prueba con otra palabra.'));
  }
  function sel(campo, et, ops, vacio) { return '<label class="bc-filtro"><span>' + et + '</span><select class="sx2-input js-ba-f" data-f="' + campo + '">' + K.ops(ops, f_[campo], vacio) + '</select></label>'; }
  function todo() {
    var ps = K.piezas(), anos = {}, fs = {}; ps.forEach(function (p) { var a = K.reciente(p).slice(0, 4); if (a) anos[a] = 1; fs[p.f] = 1; });
    return E.cabecera('Todo el material', 'Todo el material de todas las empresas, con filtros.', admin() ? boton({ texto: 'Agregar material', icono: 'nueva', variante: 'primario', clase: 'js-bc-nueva' }) : '', 'todo') +
      '<div class="bc-panel"><label class="bc-buscar">' + U.ico('lupa', 18) + '<input class="js-ba-q" type="search" autocomplete="off" placeholder="Nombre, grupo o tema" aria-label="Buscar en todo el material" value="' + U.esc(f_.q) + '" /></label><div class="bc-panel__f">' +
        sel('emp', 'Empresa', K.empresas().map(function (e) { return [e.empresa_id, e.nombre]; }), 'Todas') + sel('sec', 'Sección', K.d().secciones, 'Todas') + sel('f', 'Formato', Object.keys(fs).map(function (x) { return [x, (K.FORMATO[x] || [x])[0]]; }), 'Todos') +
        sel('ano', 'Año', Object.keys(anos).sort().reverse().map(function (a) { return [a, a]; }), 'Todos') + (admin() ? sel('est', 'Por arreglar', [['cerrada', 'Cerrado en Drive'], ['REVISAR', 'Por revisar'], ['NO_PUBLICAR', 'No publicar'], ['sintexto', 'Sin descripción']], 'Sin filtro') : '') +
        sel('orden', 'Orden', [['nuevo', 'Más nuevo'], ['nombre', 'Nombre'], ['empresa', 'Empresa']]) + '</div><div class="bc-panel__p"><div class="bc-ramas" role="group" aria-label="Cómo verlo">' + [['', 'Tarjetas'], ['lista', admin() ? 'Lista para completar' : 'Lista']].map(function (x) { return '<button type="button" class="js-ba-modo" data-v="' + x[0] + '" aria-pressed="' + ((f_.vista || '') === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' + botonElegir() + '</div></div><div id="ba-cuerpo" class="bc-cuerpo">' + cuerpoTodo() + '</div>';
  }
  function irATodo(f) { f_ = Object.assign({ q: '', emp: '', sec: '', f: '', ano: '', est: '', orden: 'nuevo' }, f); K.ctx().ir('todo'); window.scrollTo(0, 0); }

  // --- Por completar ---------------------------------------------------------------------------------------------------
  function faltaDe(e) {
    var c = K.cuenta(K.piezas().filter(function (p) { return p.e === e.empresa_id; })), gente = (Esp.datos() && Esp.datos().contactos) || [], cat = e.pres.catalogo.estado;
    return [['Presentación escrita', e.pres.que_hace && e.pres.para_quien, 'emp'], ['Logo', e.logo, 'emp'], ['Redes', e.redes.length, 'emp'], ['Catálogo', cat !== 'FALTA' && cat !== 'CONSTRUCCION', 'emp'], ['Archivos del logo', c.logos, 'logos'], ['Video', c.videos, 'videos'], ['Presentación para mostrar', c.presentaciones, 'presentaciones'],
      ['Flyer', c.flyers, 'flyers'], ['Capacitación', c.capacitacion, 'capacitacion'], ['Equipo', gente.some(function (g) { return g.empresa_id === e.empresa_id; }), 'gente']];
  }
  function cuentas() {
    var ps = K.d().piezas, d = Esp.datos() || {}, g = d.contactos || [];
    return { cerradas: ps.filter(function (p) { return p.p; }).length, revisar: ps.filter(function (p) { return p.x === 'REVISAR'; }).length, sintexto: ps.filter(function (p) { return !p.d && p.f !== 'dia'; }).length,
      correo: g.filter(function (x) { return !x.correo; }).length, cargo: g.filter(function (x) { return !x.cargo; }).length, empresa_id: g.filter(function (x) { return !x.empresa_id; }).length, foto: g.filter(function (x) { return !x.foto; }).length,
      ideas: Esp.datos() && !d.error ? Esp.pendientes('ideas') : 0, opiniones: Esp.datos() && !d.error ? Esp.pendientes('opiniones') : 0 };
  }
  function completar() {
    var c = cuentas(), es = K.empresas().filter(function (e) { return e.grupo !== 'interno'; }).map(function (e) { var l = faltaDe(e); return { e: e, l: l, ok: l.filter(function (x) { return x[1]; }).length }; }).sort(function (a, b) { return a.ok - b.ok; });
    var fila = function (n, t, x, cl, v) { return '<li' + (n ? '' : ' class="es-ok"') + '><b>' + (n ? K.num(n) : U.ico('check', 18)) + '</b><span><strong>' + t + '</strong>' + x + '</span>' + (n ? '<button type="button" class="sx2-enlace ' + cl + '" data-v="' + v + '">Ver' + U.ico('derecha', 14) + '</button>' : '') + '</li>'; };
    return E.cabecera('Por completar', 'Lo que le falta a la Biblioteca, con el botón para resolverlo.', '') +
      '<div class="bc-dos"><section class="bc-bloque"><h2>Del material</h2><ul class="bc-deudas">' + fila(c.cerradas, 'Cerrados en Drive', 'El equipo ve la tarjeta, pero no puede abrirlos. Se abren desde Drive.', 'js-ba-est', 'cerrada') + fila(c.revisar, 'Por revisar', 'Decide si quedan vigentes, no se publican o se quitan.', 'js-ba-est', 'REVISAR') +
        fila(c.sintexto, 'Sin descripción', 'Con una frase se entiende qué es antes de abrirlo.', 'js-ba-est', 'sintexto') + '</ul></section><section class="bc-bloque"><h2>De las personas y sus avisos</h2><ul class="bc-deudas">' +
        fila(c.empresa_id, 'Personas sin empresa', 'No aparecen en el equipo de ninguna.', 'js-ba-gente', 'empresa_id') + fila(c.correo, 'Personas sin correo', 'No les llegaría un comunicado.', 'js-ba-gente', 'correo') + fila(c.cargo, 'Personas sin cargo', 'No se sabe a quién preguntarle qué.', 'js-ba-gente', 'cargo') +
        (c.ideas ? fila(c.ideas, 'Ideas nuevas', 'Esperan tu respuesta.', 'js-ba-ir', 'ideas') : '') + (c.opiniones ? fila(c.opiniones, 'Comentarios nuevos', 'Esperan tu respuesta.', 'js-ba-ir', 'opiniones') : '') + '</ul></section></div>' +
      '<section class="bc-bloque"><h2>Empresa por empresa</h2><p class="bc-bloque__sub">Toca lo que falta para agregarlo. Primero salen las que tienen menos.</p><div class="bc-avances">' + es.map(function (x) {
        return '<article style="' + K.vars(x.e) + '"><header>' + K.logo(x.e) + '<div><h3><a href="' + K.hrefDe('empresa:' + x.e.empresa_id) + '" data-bcir="empresa:' + U.esc(x.e.empresa_id) + '">' + U.esc(x.e.nombre) + '</a></h3><p>' + (x.ok === x.l.length ? 'Completa' : x.ok + ' de ' + x.l.length + ' listos') + '</p></div></header><div class="bc-avance"><i style="width:' + Math.round(x.ok / x.l.length * 100) + '%"></i></div>' +
          '<div class="bc-falta">' + x.l.filter(function (y) { return !y[1]; }).map(function (y) { return '<button type="button" class="js-ba-falta" data-e="' + U.esc(x.e.empresa_id) + '" data-v="' + y[2] + '">' + U.ico('nueva', 14) + y[0] + '</button>'; }).join('') + '</div></article>'; }).join('') + '</div></section>';
  }
  /** En la portada, solo para quien administra: una línea con lo más urgente. */
  function avisoPortada() {
    if (!admin()) return '';
    var c = cuentas(), l = [[c.opiniones, 'comentario por responder', 'comentarios por responder'], [c.ideas, 'idea nueva', 'ideas nuevas'], [c.cerradas, 'material cerrado en Drive', 'materiales cerrados en Drive'], [c.revisar, 'material por revisar', 'materiales por revisar'], [c.empresa_id, 'persona sin empresa', 'personas sin empresa']].filter(function (x) { return x[0]; });
    return l.length ? '<button type="button" class="bc-tira js-ba-ir" data-v="completar">' + U.ico('tareas', 18) + '<span><b>Por completar:</b> ' + l.slice(0, 3).map(function (x) { return K.plural(x[0], x[1], x[2]); }).join(', ') + '</span><i>Ver todo' + U.ico('derecha', 14) + '</i></button>' : '';
  }

  // --- Papelera --------------------------------------------------------------------------------------------------------------
  function leerPapelera() { return api('getPapeleraBiblioteca', {}).then(function (r) { pap_ = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' }; if (donde_.indexOf('papelera|') === 0) K.ctx().pintar(); }); }
  function papelera() {
    var cab = E.cabecera('Papelera', 'Lo que se quitó de la Biblioteca. Se recupera tal como estaba, o se borra para siempre.', '');
    if (!pap_) return cab + U.esqueleto('tabla', 5);
    if (pap_.error) return cab + E.vacio('alerta', 'No se pudo cargar', pap_.error);
    var n = {}; pap_.items.forEach(function (i) { n[i.tipo] = (n[i.tipo] || 0) + 1; }); if (papTipo_ && !n[papTipo_]) papTipo_ = '';
    var l = pap_.items.filter(function (i) { return !papTipo_ || i.tipo === papTipo_; });
    if (!pap_.items.length) return cab + E.vacio('basura', 'La papelera está vacía', 'Lo que quites de la Biblioteca aparecerá aquí.');
    return cab + '<div class="bc-ramas" role="group" aria-label="Qué mostrar">' + [['', 'Todo', pap_.items.length]].concat(pap_.tipos.filter(function (t) { return n[t[0]]; }).map(function (t) { return [t[0], t[1], n[t[0]]]; })).map(function (t) { return '<button type="button" class="js-ba-ptipo" data-v="' + t[0] + '" aria-pressed="' + (papTipo_ === t[0]) + '">' + t[1] + ' <small>' + t[2] + '</small></button>'; }).join('') + '</div>' +
      '<ul class="bc-pap">' + l.slice(0, 200).map(function (i) { var e = K.empresa(i.empresa_id); return '<li><div><b>' + U.esc(i.titulo) + '</b><span>' + U.esc([K.nombreDe(pap_.tipos, i.tipo), e && e.nombre, i.detalle].filter(Boolean).join(' · ')) + '</span><small>' + U.esc((i.cuando ? 'Quitado el ' + K.fechaTexto(i.cuando.slice(0, 10), true) : '') + (i.quien ? ' por ' + i.quien : '')) + '</small></div>' +
        boton({ texto: 'Recuperar', icono: 'derivar', sm: true, clase: 'js-ba-rec', datos: { t: i.tipo, id: i.id } }) + (i.fija ? '<span class="bc-pap__fija" title="Volvería a aparecer sola: se queda oculta aquí">Queda oculta</span>' : boton({ texto: 'Borrar', icono: 'basura', sm: true, variante: 'fantasma', clase: 'js-ba-borrar', datos: { t: i.tipo, id: i.id } })) + '</li>'; }).join('') + '</ul>' + (l.length > 200 ? '<p class="bc-bloque__sub">Se muestran las 200 más recientes.</p>' : '');
  }

  // --- Eventos -----------------------------------------------------------------------------------------------------------------
  function click(ev) {
    var t = ev.target, x, v;
    if (sel_.on && (x = t.closest('.bc-pieza[data-bc]')) && !t.closest('.bc-pieza__acc')) { v = x.getAttribute('data-bc'); if (sel_.ids[v]) delete sel_.ids[v]; else sel_.ids[v] = 1; refrescarBarra(); return true; }
    if ((x = t.closest('.js-ba-guardar'))) { guardar(x.closest('[data-bc]').getAttribute('data-bc')); return true; }
    if ((x = t.closest('.js-ba-menu'))) { var p = K.buscarPieza(x.closest('[data-bc]').getAttribute('data-bc')); if (p) menuPieza(x, p); return true; }
    if (t.closest('.js-ba-elegir')) { if (sel_.on) { soltar(); K.ctx().pintar(); } else elegir(); return true; }
    if (t.closest('.js-ba-todos')) {
      // Todo lo del filtro o del grupo, aunque todavía no esté a la vista.
      var l = donde_.indexOf('todo|') === 0 ? filtrado().filter(function (q) { return !q.video && q.f !== 'dia'; }).map(function (q) { return q.id; }) : Centro.lista().map(function (q) { return q.id; });
      (l.length ? l : visibles()).slice(0, 1000).forEach(function (id) { sel_.ids[id] = 1; }); refrescarBarra(); return true;
    }
    if (t.closest('.js-ba-enviar')) { enviar(elegidos()); return true; }
    if ((x = t.closest('.js-ba-modo'))) { f_.vista = x.getAttribute('data-v'); soltar(); K.ctx().pintar(); return true; }
    if (t.closest('.js-ba-mas')) { f_.tope = (f_.tope || LARGO) + LARGO; document.getElementById('ba-cuerpo').innerHTML = cuerpoTodo(); return true; }
    if (t.closest('.js-ba-cambiar')) { cambiar(elegidos()); return true; }
    if (t.closest('.js-ba-quitar')) { v = elegidos(); quitar(v, v.length === 1 ? K.buscarPieza(v[0]).t : ''); return true; }
    if ((x = t.closest('.js-ba-info'))) { editarInfo(x); return true; }
    if ((x = t.closest('.js-ba-mascota'))) { editarMascota(K.mascota(x.getAttribute('data-m'))); return true; }
    if ((x = t.closest('.js-ba-sticker'))) { var m = K.mascota(x.getAttribute('data-m')); Centro.editar(null, { e: m.empresas[0] || '', s: 'mascotas', g: 'Stickers de ' + m.nombre, t: m.nombre + ' · ' }); return true; }
    if (t.closest('.js-ba-pegar')) { pegarLista(); return true; }
    if (t.closest('.js-ba-escribir')) { escribir(); return true; }
    if (t.closest('.js-ba-bajar')) { bajar('contactos-' + K.d().hoy + '.csv', [['Empresa', 'Nombre', 'Cargo', 'Área', 'Correo', 'Teléfono', 'Nota']].concat(E.gente().map(function (c) { return [(K.empresa(c.empresa_id) || {}).nombre || c.empresa, c.nombre, c.cargo, c.area, c.correo, c.telefono, c.nota]; }))); return true; }
    if ((x = t.closest('.js-ba-todo'))) { irATodo({ sec: x.getAttribute('data-s') || '' }); return true; }
    if ((x = t.closest('.js-ba-est'))) { v = x.getAttribute('data-v'); irATodo({ est: v, vista: v === 'sintexto' ? 'lista' : '' }); return true; }
    if ((x = t.closest('.js-ba-gente'))) { E.filtrarGente(x.getAttribute('data-v')); K.ctx().ir('contactos'); return true; }
    if ((x = t.closest('.js-ba-ir'))) { K.ctx().ir(x.getAttribute('data-v')); return true; }
    if (t.closest('.js-ba-limpiar')) { irATodo({}); return true; }
    if ((x = t.closest('.js-ba-falta'))) { v = x.getAttribute('data-v'); var e = x.getAttribute('data-e'); if (v === 'emp') Centro.editarEmpresa(K.empresa(e)); else if (v === 'gente') E.agregarPersona(e); else Centro.editar(null, { e: e, s: v }); return true; }
    if ((x = t.closest('.js-ba-ptipo'))) { papTipo_ = x.getAttribute('data-v'); K.ctx().pintar(); return true; }
    if ((x = t.closest('.js-ba-rec, .js-ba-borrar'))) {
      var d = { tipo: x.getAttribute('data-t'), id: x.getAttribute('data-id') }, it = pap_.items.filter(function (i) { return i.tipo === d.tipo && i.id === d.id; })[0];
      if (x.matches('.js-ba-rec')) hacer('restaurarBiblioteca', d, 'Recuperado.').then(leerPapelera);
      else U.confirmar({ titulo: '¿Borrar «' + it.titulo.slice(0, 80) + '» para siempre?', texto: 'No se puede deshacer.' + (d.tipo === 'pieza' ? ' El archivo en Drive sigue ahí.' : ''), boton: 'Borrar', peligro: true }).then(function (si) { if (si) api('eliminarBiblioteca', d).then(function (r) { aviso(r && r.ok ? 'Borrado para siempre.' : (r && r.message) || 'No se pudo borrar.', r && r.ok ? 'exito' : 'error'); leerPapelera(); }); });
      return true;
    }
    return false;
  }
  function entrada(ev) {
    if (!ev.target.matches('.js-ba-q')) return false;
    f_.q = ev.target.value; clearTimeout(espera_); espera_ = setTimeout(function () { var c = document.getElementById('ba-cuerpo'); if (c) c.innerHTML = cuerpoTodo(); }, 160);
    return true;
  }
  function cambio(ev) { if (ev.target.matches('.js-ba-celda')) { guardarCelda(ev.target); return true; } if (!ev.target.matches('.js-ba-f')) return false; f_[ev.target.getAttribute('data-f')] = ev.target.value; f_.tope = 0; K.ctx().pintar(); return true; }

  Esp.sumar({ todo: todo, guardados: guardados, completar: completar, papelera: papelera });
  window.SigsoBiblioAdmin = {
    /** Al cambiar de pantalla se suelta lo elegido y la papelera se vuelve a leer. */
    entrar: function (v) { if (v === donde_) return; donde_ = v; soltar(); cerrarMenu(); if (v.indexOf('papelera|') === 0) { pap_ = null; leerPapelera(); } },
    eligiendo: function () { return sel_.on; }, elegida: function (id) { return !!sel_.ids[id]; }, barra: barra, botonElegir: botonElegir,
    acciones: acciones, estrella: estrella, guardado: guardado, guardar: guardar, enviar: enviar, quitar: quitar, quitarEmpresa: quitarEmpresa,
    info: info, infoArea: infoArea, aviso: avisoPortada, click: click, entrada: entrada, cambio: cambio,
    /** Ctrl K: el material de las empresas también se encuentra desde el buscador general. */
    paleta: function (q) {
      if (!K.d() || K.d().error) return null;
      var w = K.normal(q).split(/\s+/).filter(Boolean), l = K.d().piezas.filter(function (p) { return K.coincide(p, w); });
      return l.length ? { grupo: 'Material de las empresas', items: l.slice(0, 5).map(function (p) { return { titulo: p.t, detalle: (K.empresa(p.e) || {}).nombre + ' · ' + K.nombreDe(K.d().secciones, p.s), icono: 'carpeta', ejecutar: function () { K.ctx().ir('empresa:' + p.e + ':' + p.s + ':' + K.slug(p.g || 'Otros')); setTimeout(function () { Centro.abrir(p.id); }, 400); } }; }) } : null;
    }
  };
})();
