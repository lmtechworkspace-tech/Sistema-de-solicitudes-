/**
 * admin-personas-v2.js — Administración › «Personas y accesos» (E1.1 del
 * ordenamiento de SIGSO, aprobado por el dueño el 16-12-2026; maqueta en
 * documentacion/ordenamiento-sigso/e1-maqueta.html).
 *
 * Una ficha por persona: datos, jefatura, cuenta y QUÉ PUEDE HACER en cada
 * módulo. El acceso que se muestra es el REAL (backend getPersonasAccesos lo
 * calcula con las reglas de cada módulo). En E1.1 solo se cambian desde aquí
 * los módulos que hoy decide la lista de la cuenta; el resto dice dónde se
 * cambia. Desde el 23-12-2026 cualquier módulo de la barra se le puede quitar a una
 * persona (a.op trae 0; a.base son los niveles que mueven las plantillas). Guardar usa las acciones de siempre (gestionarCuentaPortal,
 * gestionarJefatura): ningún permiso nuevo.
 *
 * Vive en el mismo contenedor que el resto de Administración (#admin-v2) y
 * se pinta solo mientras la vista activa sea 'PERSONAS'.
 */
(function () {
  'use strict';

  var U = UIv2;
  var VISTA = 'PERSONAS';
  var NOMBRE = {
    mi_trabajo: 'Mi trabajo', novedades: 'Novedades', reuniones: 'Reuniones', cumplimiento_jefaturas: 'Cumplimiento de jefaturas', proyectos: 'Proyectos',
    calidad: 'Calidad', biblioteca: 'Biblioteca', depto_plataformas: 'Dpto. de Plataformas', control_trabajadores: 'Encargos', pausas_coordinacion: 'Coordinación de pausas', podcast: 'Podcast', hompy: 'Hompy', respaldo_documental: 'Respaldo documental', checklist: 'Checklist',
    oficina: 'Oficina virtual', finanzas: 'Finanzas', credenciales: 'Credenciales', administracion: 'Administración'
  };
  var CORTO = { mi_trabajo: 'MT', novedades: 'NO', reuniones: 'RE', cumplimiento_jefaturas: 'CU', proyectos: 'PR', calidad: 'CA', biblioteca: 'BI', depto_plataformas: 'DP', control_trabajadores: 'CT',
    pausas_coordinacion: 'PA', podcast: 'PO', hompy: 'HO', respaldo_documental: 'RD', checklist: 'CH', oficina: 'OF', finanzas: 'FI', credenciales: 'CR', administracion: 'AD' };
  var NIV = ['No ve', 'Ve', 'Edita', 'Administra'];
  // E1.2: qué significa cada nivel (cuando se cambia aquí) o dónde se cambia (cuando no).
  var DONDE = {
    novedades: 'Administra quien tiene cuenta de Administrador.',
    reuniones: 'Todos ven las suyas. Crean y editan Administrador, Gerencia y el Encargado del SGC (nivel Administra de Calidad).',
    cumplimiento_jefaturas: 'Ve = integrante · Edita = jefatura. Darlo la suma a la lista de personas que se miden; quitarlo la deja sin ver el módulo, pero sigue en esa lista (se saca en Cumplimiento › Ajustes).',
    depto_plataformas: 'Edita = equipo del departamento; al sumarla también edita en la Biblioteca. Su rol (encargada, practicante…) se da dentro del módulo.',
    control_trabajadores: 'Edita = trabaja los encargos que le asignen y ve solo los suyos. La supervisión se da dentro del módulo.',
    mi_trabajo: 'Quitarlo saca la entrada del menú; sus tareas pendientes le siguen apareciendo en Inicio.',
    calidad: 'Administra = Encargado del SGC. Otros roles (Dirección, Auditor…) se dan en Calidad › Administración › Accesos.',
    biblioteca: 'Edita = equipo del Departamento de Plataformas.',
    pausas_coordinacion: 'Edita = coordinadora titular de pausas de su empresa.',
    finanzas: 'Bóveda: aquí se puede quitar. Darla por primera vez se hace en la lista del servidor, con su código del autenticador.',
    credenciales: 'Bóveda: aquí se puede quitar. Darla por primera vez se hace dentro de Credenciales, eligiendo sus categorías.',
    administracion: 'Administra = cuenta de tipo Administrador.',
    respaldo_documental: 'Quien lo tiene pide documentos a los clientes con un enlace y revisa lo que suben. El Administrador lo ve siempre.',
    checklist: 'Edita = marca, comenta y agrega puntos en todas las listas. Administrador y Gerencia lo tienen siempre.'
  };
  // Los que hoy decide la lista `modulos` de la cuenta: estos sí se cambian aquí.
  var EDITABLES = ['proyectos', 'calidad', 'pausas_coordinacion', 'podcast', 'hompy', 'oficina', 'respaldo_documental', 'checklist'];
  // Los que tienen todos: en el alta parten activados y se pueden quitar.
  var DE_TODOS = ['mi_trabajo', 'novedades', 'reuniones', 'biblioteca'];
  var VALIDOS = ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'gerencia', 'jefatura', 'administracion', 'pausas', 'pausas_coordinacion',
    'mi_trabajo', 'proyectos', 'calidad', 'control_interno', 'hompy', 'asistente', 'oficina', 'podcast', 'respaldo_documental', 'checklist'];
  var PLANTILLAS = [
    { id: 'personal', nombre: 'Personal', desc: 'Analistas, asistentes y apoyo', rol: 'DEV', mods: ['proyectos', 'calidad', 'oficina'] },
    { id: 'jefatura', nombre: 'Jefatura', desc: 'Lidera un equipo o un área', rol: 'DEV', mods: ['proyectos', 'calidad', 'oficina', 'podcast'] },
    { id: 'gerencia', nombre: 'Gerencia', desc: 'Ve todo; edita lo de gestión', rol: 'GERENCIA', mods: ['proyectos', 'calidad', 'oficina', 'podcast', 'hompy'] },
    { id: 'plataformas', nombre: 'Plataformas', desc: 'Equipo del Departamento de Plataformas', rol: 'DEV', mods: ['proyectos', 'calidad', 'oficina'], niv: { biblioteca: 2 } },
    { id: 'admin', nombre: 'Administrador', desc: 'Configura SIGSO', rol: 'ADM', mods: ['proyectos', 'calidad', 'pausas_coordinacion', 'podcast', 'hompy', 'oficina'], niv: { administracion: 3 } },
    { id: 'lectura', nombre: 'Solo lectura', desc: 'Practicantes o externos', rol: 'DEV', mods: ['oficina'] }
  ];
  var TIPOS = [{ v: 'DEV', t: 'Personal' }, { v: 'GERENCIA', t: 'Gerencia' }, { v: 'ADM', t: 'Administrador' }];
  var ROL_VIEJO = { ANA: 'Gestor/Analista', DEV: 'Personal', SOLICITANTE: 'Solicitante', JEFATURA: 'Jefatura', GERENCIA: 'Gerencia', ADM: 'Administrador' };

  var datos_ = null, turno_ = 0, tab_ = 'lista', filtro_ = 'activas', q_ = '', histGeneral_ = null;

  // --- utilidades ---------------------------------------------------------------------
  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function esc(t) { return U.esc(t === undefined || t === null ? '' : t); }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
  var modo_ = 'personas';
  function activa() { return window.SigsoAdmin && SigsoAdmin.vista && SigsoAdmin.vista() === (modo_ === 'organigrama' ? 'ORGANIGRAMA' : VISTA); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function fecha(v) {
    if (!v) return 'Nunca';
    var d = new Date(v); if (isNaN(d)) return String(v);
    var dias = Math.floor((Date.now() - d.getTime()) / 864e5);
    if (dias <= 0) return 'Hoy';
    if (dias === 1) return 'Ayer';
    if (dias < 30) return 'Hace ' + dias + ' días';
    return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function persona(p, tam) { return U.avatar({ nombre: p.nombre, email: (p.emails || [])[0] || '' }, tam || 'sm'); }
  function campo(et, control, ayuda) {
    return '<label class="sx2-campo"><span class="sx2-campo__et">' + esc(et) + '</span>' + control + (ayuda ? '<span class="sx2-campo__ayuda">' + esc(ayuda) + '</span>' : '') + '</label>';
  }
  function input(nombre, valor, extra) { return '<input class="sx2-input" name="' + nombre + '" value="' + esc(valor) + '"' + (extra || '') + '>'; }
  function opciones(lista, valor, vacio) {
    return (vacio !== undefined ? '<option value="">' + esc(vacio) + '</option>' : '') +
      lista.map(function (o) { return '<option value="' + esc(o.v) + '"' + (String(o.v) === String(valor || '') ? ' selected' : '') + '>' + esc(o.t) + '</option>'; }).join('');
  }
  function celda(n) { return '<i class="ap2-n ap2-n' + n + '" aria-label="' + NIV[n] + '">' + ['·', 'V', 'E', 'A'][n] + '</i>'; }
  function tipoDe(rol) { return rol === 'ADM' || rol === 'GERENCIA' ? rol : 'DEV'; }
  function porId(id) { return (datos_.personas || []).filter(function (p) { return p.cuenta_id === id; })[0]; }
  function jefesPosibles(excepto) {
    return (datos_.personas || []).filter(function (p) { return p.activo && p.cuenta_id !== excepto && p.emails[0]; })
      .map(function (p) { return { v: p.emails[0], t: p.nombre + (p.cargo ? ' · ' + p.cargo : '') }; })
      .sort(function (a, b) { return a.t.localeCompare(b.t, 'es'); });
  }

  // --- contenedor ---------------------------------------------------------------------
  function contenedor() {
    var s = document.getElementById('modulo-administracion');
    if (!s) return null;
    var c = document.getElementById('admin-v2');
    if (!c) { c = document.createElement('div'); c.id = 'admin-v2'; c.className = 'sx2'; }
    // E1.3: si quedó prestado a Coordinación de pausas, vuelve a Administración.
    if (c.parentNode !== s) s.appendChild(c);
    c.hidden = false;
    s.classList.add('admin-v2-activa');
    return c;
  }
  function banda(acciones) {
    var org = modo_ === 'organigrama';
    return '<header class="sx2-cabecera gde-banda ap2-banda"><div class="sx2-cabecera__txt">' +
      '<nav class="gde-migas" aria-label="Ruta"><span>Administración</span>' + U.ico('derecha', 12) + '<span>' + (org ? 'Organización' : 'Personas y accesos') + '</span></nav>' +
      '<h1>' + (org ? 'Organigrama' : 'Personas y accesos') + '</h1><span class="sx2-tenue" style="font-size:.875rem">' +
      (org ? 'Quién responde a quién, armado con la jefatura de cada ficha. Clic en una persona para cambiar su jefatura.' : 'Una ficha por persona: datos, jefatura, cuenta y qué puede hacer en cada módulo.') + '</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }

  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina ap2">' + banda() + U.esqueleto('tabla', 6) + '</div>';
    api('getPersonasAccesos', {}).then(function (r) {
      if (t !== turno_ || !activa()) return;
      if (!r || !r.ok) {
        c.innerHTML = '<div class="sx2-pagina ap2">' + banda() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || 'Inténtalo de nuevo.' }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      histGeneral_ = null;
      pintar();
    });
  }

  // --- página -------------------------------------------------------------------------
  function cuenta(f) { return (datos_.personas || []).filter(function (p) { return p.alertas[f]; }).length; }
  function gk(o) {
    return '<button type="button" class="gk gk--' + o.tono + ' js-ap2-filtro' + (filtro_ === o.f ? ' is-activo' : '') + '" data-f="' + o.f + '" aria-pressed="' + (filtro_ === o.f) + '">' +
      '<span class="gk__txt"><span class="gk__et">' + esc(o.et) + '</span><b class="gk__val">' + o.v + '</b><span class="gk__sub">' + esc(o.sub) + '</span></span>' +
      '<span class="gk__ico" aria-hidden="true">' + U.ico(o.ico, 22) + '</span></button>';
  }
  function filtradas() {
    var lista = datos_.personas || [];
    if (filtro_ === 'activas') lista = lista.filter(function (p) { return p.activo; });
    else if (filtro_ === 'inactivas') lista = lista.filter(function (p) { return !p.activo; });
    else lista = lista.filter(function (p) { return p.alertas[filtro_]; });
    if (q_) {
      var ws = norm(q_).split(/\s+/).filter(Boolean);
      lista = lista.filter(function (p) { var h = norm([p.nombre, p.cargo, p.area, p.usuario, (p.emails || []).join(' '), p.jefatura ? p.jefatura.nombre : ''].join(' ')); return ws.every(function (w) { return h.indexOf(w) !== -1; }); });
    }
    return lista;
  }
  // --- organigrama (E1.3) ---------------------------------------------------------------
  function organigrama() {
    var act = (datos_.personas || []).filter(function (p) { return p.activo; });
    var porCorreo = {};
    act.forEach(function (p) { (p.emails || []).forEach(function (e) { porCorreo[e] = p; }); });
    var hijos = {}, raices = [], sueltos = {};
    act.forEach(function (p) {
      var j = p.jefatura && porCorreo[p.jefatura.email];
      if (j && j !== p) (hijos[j.cuenta_id] = hijos[j.cuenta_id] || []).push(p);
      else if (p.jefatura && !j) (sueltos[p.jefatura.email] = sueltos[p.jefatura.email] || []).push(p);
      else raices.push(p);
    });
    var orden = function (a, b) { return ((b.rol === 'GERENCIA') - (a.rol === 'GERENCIA')) || ((hijos[b.cuenta_id] || []).length - (hijos[a.cuenta_id] || []).length) || a.nombre.localeCompare(b.nombre, 'es'); };
    var vistos = {};
    function nodo(p, nivel) {
      if (vistos[p.cuenta_id] || nivel > 12) return '';
      vistos[p.cuenta_id] = true;
      var h = (hijos[p.cuenta_id] || []).slice().sort(orden);
      return '<li><button type="button" class="ap2-org__n js-ap2-fila" data-id="' + esc(p.cuenta_id) + '">' + persona(p, 'sm') +
        '<span class="ap2-org__t"><b>' + esc(p.nombre) + '</b><small>' + esc(p.cargo || p.area || '—') + '</small></span>' +
        (h.length ? '<span class="ap2-org__c" title="Personas a cargo">' + h.length + '</span>' : '') + '</button>' +
        (h.length ? '<ul>' + h.map(function (x) { return nodo(x, nivel + 1); }).join('') + '</ul>' : '') + '</li>';
    }
    var conEquipo = raices.filter(function (p) { return (hijos[p.cuenta_id] || []).length; }).sort(orden);
    var solos = raices.filter(function (p) { return !(hijos[p.cuenta_id] || []).length; }).sort(orden);
    var html = '<div class="ap2-org"><ul class="ap2-org__arbol">' + conEquipo.map(function (p) { return nodo(p, 0); }).join('') + '</ul></div>';
    var claves = Object.keys(sueltos);
    if (claves.length) {
      html += '<div class="ap2-org__aparte"><h3>Con una jefatura que no es ninguna cuenta</h3><p class="ap2-nota">Su jefatura es un correo que no corresponde a nadie con cuenta activa. Ábrelas y elige su jefatura.</p>' +
        claves.map(function (e) { return '<div class="ap2-org__grupo"><small>' + esc(e) + '</small><ul class="ap2-org__plano">' + sueltos[e].map(function (p) { return nodo(p, 0); }).join('') + '</ul></div>'; }).join('') + '</div>';
    }
    if (solos.length) {
      html += '<div class="ap2-org__aparte"><h3>Sin jefatura (' + solos.length + ')</h3><p class="ap2-nota">No aparecen en ningún equipo.' + (solos.some(function (p) { return p.rol === 'GERENCIA'; }) ? ' La Gerencia puede no tener jefatura.' : '') + '</p>' +
        '<ul class="ap2-org__plano">' + solos.map(function (p) { return nodo(p, 0); }).join('') + '</ul></div>';
    }
    return html;
  }
  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    if (modo_ === 'organigrama') {
      c.innerHTML = '<div class="sx2-pagina ap2">' + banda(U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-ap2-recargar' })) +
        '<section class="sx2-card ap2-card ap2-org-card">' + organigrama() + '</section></div>';
      return;
    }
    var foco = document.activeElement && document.activeElement.classList.contains('js-ap2-q');
    var act = (datos_.personas || []).filter(function (p) { return p.activo; });
    var kpis = '<div class="gk-fila ap2-kpis">' +
      gk({ f: 'activas', tono: 'ok', et: 'Personas activas', v: act.length, sub: act.filter(function (p) { return p.ultimo_acceso && (Date.now() - new Date(p.ultimo_acceso)) < 30 * 864e5; }).length + ' entraron en los últimos 30 días', ico: 'equipo' }) +
      gk({ f: 'sin_modulos', tono: cuenta('sin_modulos') ? 'mal' : 'sin', et: 'Sin módulos propios', v: cuenta('sin_modulos'), sub: 'solo ven Inicio, Mi trabajo y Novedades', ico: 'alerta' }) +
      gk({ f: 'sin_jefatura', tono: cuenta('sin_jefatura') ? 'ojo' : 'sin', et: 'Sin jefatura', v: cuenta('sin_jefatura'), sub: 'no aparecen en ningún equipo', ico: 'persona' }) +
      gk({ f: 'nunca_entro', tono: cuenta('nunca_entro') ? 'ojo' : 'sin', et: 'Nunca entraron', v: cuenta('nunca_entro'), sub: 'la clave temporal sigue sin usar', ico: 'llave' }) + '</div>';
    var pest = '<nav class="ap2-pest" aria-label="Vistas">' + [['lista', 'Personas'], ['matriz', 'Quién ve qué'], ['plantillas', 'Plantillas por cargo'], ['historial', 'Historial de cambios']].map(function (x) {
      return '<button type="button" class="ap2-pest__b js-ap2-tab' + (tab_ === x[0] ? ' is-activa' : '') + '" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</nav>';
    var cuerpo = tab_ === 'matriz' ? matriz() : tab_ === 'plantillas' ? plantillas() : tab_ === 'historial' ? '<div class="ap2-hist-pag">' + (histGeneral_ ? historialHtml(histGeneral_, true) : U.esqueleto('tabla', 4)) + '</div>' : lista();
    if (tab_ === 'historial' && !histGeneral_) api('getHistorialAccesos', {}).then(function (r) { histGeneral_ = (r && r.ok && r.data.cambios) || []; if (tab_ === 'historial' && activa()) pintar(); });
    c.innerHTML = '<div class="sx2-pagina ap2">' + banda(U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-ap2-recargar' }) +
      U.boton({ texto: 'Nueva persona', icono: 'nueva', variante: 'primario', clase: 'js-ap2-nueva' })) + kpis +
      '<section class="sx2-card ap2-card">' + pest + cuerpo + '</section></div>';
    if (foco) { var q = c.querySelector('.js-ap2-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }
  function barraFiltros() {
    var n = function (f) { return (datos_.personas || []).filter(function (p) { return f === 'activas' ? p.activo : !p.activo; }).length; };
    return '<div class="ap2-barra"><label class="sx2-buscar">' + U.ico('lupa', 16) + '<input class="sx2-input js-ap2-q" type="search" placeholder="Buscar por nombre, cargo, área o jefatura" value="' + esc(q_) + '"></label>' +
      U.chip({ texto: 'Activas', n: n('activas'), activo: filtro_ === 'activas', clase: 'js-ap2-filtro', datos: { f: 'activas' } }) +
      U.chip({ texto: 'Inactivas', n: n('inactivas'), activo: filtro_ === 'inactivas', clase: 'js-ap2-filtro', datos: { f: 'inactivas' } }) +
      '<span class="ap2-pista">Clic en una persona para abrir su ficha</span></div>';
  }
  function chipsMods(p) {
    var ids = (datos_.modulos || []).map(function (m) { return m.id; }).filter(function (k) { return (datos_.comunes || []).indexOf(k) === -1 && p.accesos[k] && p.accesos[k].n > 0; });
    return ids.length ? '<span class="ap2-mods">' + ids.map(function (k) { return '<i class="ap2-n ap2-n' + p.accesos[k].n + '" title="' + esc(NOMBRE[k] + ': ' + NIV[p.accesos[k].n]) + '">' + CORTO[k] + '</i>'; }).join('') + '</span>'
      : U.badge('Sin módulos propios', 'critico', true);
  }
  function lista() {
    var l = filtradas();
    return barraFiltros() + (l.length ? '<div class="sx2-tabla-wrap"><table class="sx2-tabla ap2-tabla"><thead><tr><th>Persona</th><th>Área</th><th>Jefatura</th><th>Cuenta</th><th>Qué ve</th><th>Último ingreso</th></tr></thead><tbody>' +
      l.map(function (p) {
        var est = !p.activo ? U.badge('Inactiva', 'neutro') : p.alertas.clave_sin_usar ? U.badge('Clave sin usar', 'alerta') : U.badge('Activa', 'ok');
        return '<tr class="ap2-fila js-ap2-fila" tabindex="0" data-id="' + esc(p.cuenta_id) + '"><td><span class="ap2-per">' + persona(p) + '<span><b>' + esc(p.nombre) + '</b><small>' + esc(p.cargo || 'Sin cargo') + '</small></span></span></td>' +
          '<td>' + (p.area ? esc(p.area) : '<span class="sx2-tenue">—</span>') + '</td>' +
          '<td>' + (p.jefatura ? esc(p.jefatura.nombre) : p.rol === 'GERENCIA' ? '<span class="sx2-tenue">—</span>' : U.badge('Sin jefatura', 'alerta', true)) + '</td>' +
          '<td>' + est + '</td><td>' + chipsMods(p) + '</td><td class="sx2-tenue">' + esc(fecha(p.ultimo_acceso)) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : '<div class="ap2-vacio">' + U.vacio({ icono: 'lupa', titulo: 'Nadie con este filtro', texto: 'Cambia la búsqueda o el filtro.' }) + '</div>');
  }
  function matriz() {
    var mods = datos_.modulos || [], l = filtradas();
    return barraFiltros() + '<div class="ap2-leyenda">' + [0, 1, 2, 3].map(function (n) { return '<span>' + celda(n) + ' ' + NIV[n] + '</span>'; }).join('') +
      '<span class="ap2-pista">Pasa el mouse sobre una celda para ver de dónde sale · clic en una celda para cambiarla · clic en el nombre abre la ficha</span></div>' +
      '<div class="sx2-tabla-wrap"><table class="sx2-tabla ap2-matriz"><thead><tr><th>Persona</th>' + mods.map(function (m) { return '<th title="' + esc(NOMBRE[m.id]) + '">' + CORTO[m.id] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      l.map(function (p) {
        return '<tr class="ap2-fila js-ap2-fila" tabindex="0" data-id="' + esc(p.cuenta_id) + '"><td><span class="ap2-per">' + persona(p, 'xs') + '<span>' + esc(p.nombre) + '</span></span></td>' +
          mods.map(function (m) {
            var a = p.accesos[m.id] || { n: 0, de: '', op: [] }, ed = a.op && a.op.length;
            return '<td' + (ed ? ' class="ap2-celda js-ap2-celda" data-id="' + esc(p.cuenta_id) + '" data-mod="' + m.id + '"' : '') + ' title="' + esc(NOMBRE[m.id] + ': ' + NIV[a.n] + ' — ' + a.de + (ed ? ' · clic para cambiar' : '')) + '">' + celda(a.n) + '</td>';
          }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function plantillas() {
    return '<p class="ap2-nota">Al crear a alguien se elige una plantilla y queda con esos accesos; después se ajusta persona por persona. Una plantilla nunca le quita a nadie lo que administra. Mi trabajo, Novedades, Reuniones y Biblioteca los tienen todos, salvo que se los quites a alguien en su ficha.</p>' +
      '<div class="ap2-plantillas">' + PLANTILLAS.map(function (pl) {
        return '<div class="ap2-pl"><h3>' + esc(pl.nombre) + '</h3><p>' + esc(pl.desc) + ' · tipo de cuenta ' + esc(TIPOS.filter(function (t) { return t.v === pl.rol; })[0].t) + '</p><span class="ap2-mods">' +
          pl.mods.map(function (k) { return '<i class="ap2-n ap2-n1" title="' + esc(NOMBRE[k]) + '">' + CORTO[k] + '</i>'; }).join('') +
          Object.keys(pl.niv || {}).map(function (k) { return '<i class="ap2-n ap2-n' + pl.niv[k] + '" title="' + esc(NOMBRE[k] + ': ' + NIV[pl.niv[k]]) + '">' + CORTO[k] + '</i>'; }).join('') + '</span>' +
          (pl.nota ? '<small>' + esc(pl.nota) + '</small>' : '') + '</div>';
      }).join('') + '</div>';
  }

  // --- ficha --------------------------------------------------------------------------
  function modulosConEditables(actuales, elegidos) {
    var base = (actuales || []).filter(function (m) { return VALIDOS.indexOf(m) !== -1 && EDITABLES.indexOf(m) === -1; });
    if (base.indexOf('mi_trabajo') === -1) base.push('mi_trabajo');
    return base.concat(elegidos.filter(function (m) { return EDITABLES.indexOf(m) !== -1; }));
  }
  // E1.2: cada módulo muestra los niveles a los que se puede llevar desde aquí (a.op, los
  // decide el servidor); pend = cambios marcados y aún sin guardar.
  function grilla(accesos, pend) {
    var grupos = [];
    (datos_.modulos || []).forEach(function (m) { var g = grupos.filter(function (x) { return x.n === m.grupo; })[0]; if (!g) grupos.push(g = { n: m.grupo, l: [] }); g.l.push(m); });
    return '<div class="ap2-grilla">' + grupos.map(function (g) {
      return '<div class="ap2-grilla__g">' + esc(g.n) + '</div>' + g.l.map(function (m) {
        var a = accesos[m.id] || { n: 0, de: '', op: [] }, ed = a.op && a.op.length;
        var nivel = pend[m.id] !== undefined ? pend[m.id] : a.n;
        var control = ed
          ? U.segmento(a.op.map(function (n) { return { id: String(n), texto: NIV[n] }; }), String(nivel), 'js-ap2-niv" data-mod="' + m.id)
          : '<span class="ap2-nivel ap2-nivel' + nivel + '">' + NIV[nivel] + '</span>';
        var cambio = pend[m.id] !== undefined ? '<em class="ap2-cambio">' + NIV[a.n] + ' → ' + NIV[nivel] + ' · sin guardar</em>' : '';
        return '<div class="ap2-grilla__f' + (cambio ? ' is-cambio' : '') + '"><div><b>' + esc(NOMBRE[m.id]) + '</b>' + cambio + '<small>' + esc(a.de) + (DONDE[m.id] ? ' · ' + esc(DONDE[m.id]) : '') + '</small></div>' + control + '</div>';
      }).join('');
    }).join('') + '</div>';
  }
  // Una plantilla marca sus módulos en Ve (o el nivel que diga) y los demás en No ve,
  // solo donde se puede; nunca baja a alguien que hoy Administra.
  function pendDePlantilla(accesos, pl) {
    var pend = {};
    (datos_.modulos || []).forEach(function (m) {
      var a = accesos[m.id]; if (!a || !a.base || !a.base.length) return;
      // Lo que maneja la lista propia de cada módulo no lo mueve una plantilla de cargo, y lo que se le
      // quitó a la persona no vuelve solo, salvo que la plantilla lo pida.
      var pedido = pl.mods.indexOf(m.id) !== -1 || (pl.niv && pl.niv[m.id] !== undefined);
      if (!pedido && (a.oculto || ['cumplimiento_jefaturas', 'depto_plataformas', 'control_trabajadores'].indexOf(m.id) !== -1)) return;
      var meta = (pl.niv && pl.niv[m.id] !== undefined) ? pl.niv[m.id] : pl.mods.indexOf(m.id) !== -1 ? 1 : (m.id === 'administracion' ? a.n : Math.min.apply(null, a.base));
      if (a.n === 3 && meta < 3) return;
      if (a.base.indexOf(meta) === -1 || meta === a.n) return;
      pend[m.id] = meta;
    });
    return pend;
  }
  function textoCambios(r) {
    return (r.data && r.data.aplicados || []).map(function (x) { return NOMBRE[x.modulo] + ': ' + NIV[x.antes] + ' → ' + NIV[x.despues]; })
      .concat((r.data && r.data.omitidos || []).map(function (x) { return NOMBRE[x.modulo] + ' ya queda en ' + NIV[x.nivel] + ' (' + x.motivo + ')'; })).join(' · ');
  }
  function historialHtml(lista, conPersona) {
    if (!lista.length) return U.vacio({ icono: 'reloj', titulo: 'Sin cambios todavía', texto: 'Cada cambio de acceso hecho desde aquí queda anotado: quién, cuándo y qué.' });
    return '<ol class="ap2-hist">' + lista.map(function (h) {
      return '<li><time>' + esc(new Date(h.fecha).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })) + '</time><div>' +
        (conPersona ? '<b>' + esc(h.persona_nombre) + '</b> · ' : '') + esc(NOMBRE[h.modulo] || h.modulo) + ': ' + celda(h.nivel_antes) + ' → ' + celda(h.nivel_despues) +
        '<small>' + esc(h.detalle) + ' · por ' + esc(h.por_nombre || h.por_email) + '</small></div></li>';
    }).join('') + '</ol>';
  }

  function abrirFicha(id, pestana) {
    var p = porId(id);
    if (!p) return;
    var pest = pestana || 'datos';
    var pend = {}, hist_ = null, uso_ = null;
    var d = U.drawer({ titulo: p.nombre, subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + esc([p.cargo, p.area].filter(Boolean).join(' · ') || p.usuario) + '</span>', cuerpo: '', pie: ' ' });
    d.el.classList.add('ap2-drawer');
    function pie(html) { d.el.querySelector('.sx2-drawer__pie').innerHTML = html; }
    function pintarD() {
      var h = U.segmento([{ id: 'datos', texto: 'Datos' }, { id: 'accesos', texto: 'Accesos' }, { id: 'cuenta', texto: 'Cuenta' }, { id: 'uso', texto: 'Uso' }, { id: 'historial', texto: 'Historial' }], pest, 'js-ap2-dtab');
      var alertas = [];
      if (p.alertas.sin_modulos) alertas.push('Hoy solo ve Inicio, Mi trabajo y Novedades. Usaba Solicitudes, que se retiró: en Accesos puedes aplicarle una plantilla.');
      if (p.alertas.sin_jefatura) alertas.push('No tiene jefatura: no aparece en ningún equipo.');
      if (p.alertas.nunca_entro) alertas.push('Nunca ha entrado a SIGSO.');
      if (alertas.length) h += '<div class="ap2-alerta">' + alertas.map(function (a) { return '<p>' + esc(a) + '</p>'; }).join('') + '</div>';
      if (pest === 'datos') {
        h += '<form class="sx2-form js-ap2-datos" novalidate><h3 class="sx2-seccion-drawer__titulo">Quién es</h3>' +
          '<div class="sx2-form__fila">' + campo('Nombre completo', input('nombre', p.nombre)) + campo('Cargo', input('cargo', p.cargo)) + '</div>' +
          campo('Correos (separados por coma)', input('emails', (p.emails || []).join(', ')), 'SIGSO la reconoce por estos correos. El primero es el principal.') +
          '<div class="sx2-form__fila">' + campo('Empresa (código)', input('empresa_id', p.empresa_id)) + campo('RUT', '<input class="sx2-input" value="' + esc(p.rut || '—') + '" disabled>', 'Se edita en Calidad › Personas.') + '</div>' +
          '<h3 class="sx2-seccion-drawer__titulo">Dónde trabaja</h3>' +
          '<div class="sx2-form__fila">' + campo('Su jefatura', '<select class="sx2-select" name="jefe">' + opciones(jefesPosibles(p.cuenta_id), p.jefatura ? p.jefatura.email : '', 'Sin jefatura') + '</select>',
            p.jefatura ? 'Hoy viene de ' + p.jefatura.de + '.' : 'Define su equipo en Cumplimiento y en Mi trabajo.') +
            campo('Área', '<input class="sx2-input" value="' + esc(p.area || '—') + '" disabled>', 'Se edita en Calidad › Personas.') + '</div>' +
          '<p class="ap2-equipo"><b>Tiene a cargo:</b> ' + (p.equipo.length ? esc(p.equipo.join(', ')) : 'nadie') + '</p>' +
          '<p class="sx2-campo__error js-ap2-error" hidden></p></form>';
        pie(U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + U.boton({ texto: 'Guardar datos', icono: 'check', variante: 'primario', clase: 'js-ap2-guardar-datos' }));
      } else if (pest === 'accesos') {
        h += '<div class="ap2-solo"><span>¿Necesita ver solo uno o dos módulos? Quítalos todos y activa los que correspondan.</span>' + U.boton({ texto: 'Quitar todos', icono: 'equis', sm: true, clase: 'js-ap2-ninguno' }) + '</div>' +
          '<div class="ap2-plant">' + campo('Aplicar plantilla de cargo', '<select class="sx2-select js-ap2-plantilla">' + opciones(PLANTILLAS.map(function (x) { return { v: x.id, t: x.nombre + ' — ' + x.desc }; }), '', 'Elegir…') + '</select>',
          'Marca los niveles de la plantilla; después puedes ajustar uno por uno. Nunca le quita lo que administra.') + '</div>' +
          grilla(p.accesos, pend) +
          '<p class="ap2-nota">Lo que cambias aquí rige desde que guardas: cada módulo lo revisa en su servidor. Queda en el Historial. «No ve» saca el módulo de su menú; Inicio queda siempre.</p>';
        var n = Object.keys(pend).length;
        pie((n ? '<span class="sx2-tenue ap2-paso">' + n + (n === 1 ? ' cambio sin guardar' : ' cambios sin guardar') + '</span>' : '') +
          U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + U.boton({ texto: 'Guardar accesos', icono: 'check', variante: 'primario', clase: 'js-ap2-guardar-accesos', deshabilitado: !n }));
      } else if (pest === 'uso') {
        // U3 (17-12): sus módulos por semana y su contador de videos (admin-uso-v2.js).
        h += uso_ || U.esqueleto('tabla', 4);
        pie(U.boton({ texto: 'Cerrar', clase: 'js-sx2-drawer-cerrar' }));
        if (!uso_ && window.SigsoAdminUso) SigsoAdminUso.cargarFicha(p.cuenta_id).then(function (html) { uso_ = html; if (pest === 'uso') pintarD(); });
      } else if (pest === 'historial') {
        h += hist_ ? historialHtml(hist_, false) : U.esqueleto('tabla', 3);
        pie(U.boton({ texto: 'Cerrar', clase: 'js-sx2-drawer-cerrar' }));
        if (!hist_) api('getHistorialAccesos', { cuenta_id: p.cuenta_id }).then(function (r) { hist_ = (r && r.ok && r.data.cambios) || []; if (pest === 'historial') pintarD(); });
      } else {
        var tipo = tipoDe(p.rol);
        h += '<dl class="sx2-dato"><dt>Usuario</dt><dd><strong>' + esc(p.usuario) + '</strong></dd>' +
          '<dt>Estado</dt><dd>' + (p.activo ? U.badge('Activa', 'ok') : U.badge('Inactiva', 'neutro')) + (p.debe_cambiar_password ? ' ' + U.badge('Clave temporal sin cambiar', 'alerta', true) : '') + '</dd>' +
          '<dt>Último ingreso</dt><dd>' + esc(fecha(p.ultimo_acceso)) + '</dd></dl>' +
          '<form class="sx2-form js-ap2-cuenta" novalidate>' + campo('Tipo de cuenta', '<select class="sx2-select" name="rol">' + opciones(TIPOS, tipo) + '</select>',
            (p.rol !== tipo ? 'Hoy figura como «' + (ROL_VIEJO[p.rol] || p.rol) + '», que ahora es Personal. Solo cambia si guardas otro tipo. ' : '') + 'Administrador da Administración y administra todos los módulos.') + '</form>' +
          '<div class="sx2-flex" style="gap:6px;flex-wrap:wrap;margin-top:12px">' +
            U.boton({ texto: 'Generar clave temporal y enviar', icono: 'llave', sm: true, clase: 'js-ap2-clave' }) +
            U.boton({ texto: p.activo ? 'Desactivar cuenta' : 'Activar cuenta', icono: p.activo ? 'equis' : 'check', sm: true, clase: 'js-ap2-activar' }) + '</div>' +
          '<p class="ap2-nota">Desactivar no borra la ficha: la persona sigue en el historial, en sus tareas y en las minutas. Cambiar usuario o asignar una clave a mano sigue en Cuentas plataforma.</p>';
        pie(U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + U.boton({ texto: 'Guardar tipo de cuenta', icono: 'check', variante: 'primario', clase: 'js-ap2-guardar-cuenta' }));
      }
      d.cuerpo(h);
    }
    function trasGuardar(msg) { aviso(msg); d.cerrar(true); cargar(true); }
    function error(m) { var e = d.el.querySelector('.js-ap2-error'); if (e) { e.textContent = m; e.hidden = false; } else aviso(m, 'error'); }

    d.el.addEventListener('change', function (ev) {
      if (ev.target.classList.contains('js-ap2-plantilla') && ev.target.value) {
        var pl = PLANTILLAS.filter(function (x) { return x.id === ev.target.value; })[0];
        pend = pendDePlantilla(p.accesos, pl);
        pintarD();
        aviso(Object.keys(pend).length ? 'Plantilla «' + pl.nombre + '» marcada. Revisa y guarda.' : 'Ya tiene lo que da la plantilla «' + pl.nombre + '».', 'info');
      }
    });
    d.el.addEventListener('click', function (ev) {
      var t = ev.target, b;
      if ((b = t.closest('.js-ap2-dtab'))) { pest = b.getAttribute('data-id'); pintarD(); return; }
      if ((b = t.closest('.js-ap2-niv'))) {
        var m = b.getAttribute('data-mod'), nv = Number(b.getAttribute('data-id'));
        if (nv === (p.accesos[m] || {}).n) delete pend[m]; else pend[m] = nv;
        pintarD(); return;
      }
      if (t.closest('.js-ap2-ninguno')) {
        // Administración no: es el tipo de cuenta, se cambia a propósito y por separado.
        (datos_.modulos || []).forEach(function (m2) {
          var a2 = p.accesos[m2.id];
          if (m2.id === 'administracion' || !a2 || a2.op.indexOf(0) === -1) return;
          if (a2.n === 0) delete pend[m2.id]; else pend[m2.id] = 0;
        });
        pintarD(); return;
      }
      if (t.closest('.js-ap2-guardar-accesos')) {
        var cambios = Object.keys(pend).map(function (k) { return { modulo: k, nivel: pend[k] }; });
        if (!cambios.length) return;
        b = t.closest('.js-ap2-guardar-accesos'); b.disabled = true;
        api('guardarAccesosPersona', { cuenta_id: p.cuenta_id, cambios: cambios }).then(function (r) {
          if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); d.cerrar(true); cargar(true); return; }
          trasGuardar('Accesos de ' + p.nombre + ' guardados. ' + textoCambios(r));
        });
        return;
      }
      if (t.closest('.js-ap2-guardar-datos')) {
        var f = d.el.querySelector('.js-ap2-datos'), x = {};
        ['nombre', 'cargo', 'emails', 'empresa_id', 'jefe'].forEach(function (k) { x[k] = f.elements[k].value.trim(); });
        if (!x.nombre) return error('Indica el nombre.');
        var correos = x.emails.split(/[,;\s]+/).filter(Boolean);
        if (!correos.length) return error('Indica al menos un correo.');
        api('gestionarCuentaPortal', { operacion: 'actualizar', cuenta_id: p.cuenta_id, nombre: x.nombre, cargo: x.cargo, emails: correos, empresa_id: x.empresa_id }).then(function (r) {
          if (!r || !r.ok) return error((r && r.message) || 'No se pudo guardar.');
          var antes = p.jefatura ? p.jefatura.email : '';
          if (x.jefe === antes) return trasGuardar('Datos guardados.');
          var pasos = Promise.resolve({ ok: true });
          if (p.jefatura && p.jefatura.jefatura_id) pasos = api('gestionarJefatura', { operacion: 'eliminar', jefatura_id: p.jefatura.jefatura_id });
          pasos.then(function (r1) {
            if (!r1 || !r1.ok) return error((r1 && r1.message) || 'No se pudo cambiar la jefatura.');
            if (!x.jefe) return trasGuardar('Datos guardados. Quedó sin jefatura.');
            api('gestionarJefatura', { operacion: 'crear', jefe_email: x.jefe, subordinado_email: correos[0] }).then(function (r2) {
              if (!r2 || !r2.ok) return error((r2 && r2.message) || 'No se pudo asignar la jefatura.');
              trasGuardar('Datos y jefatura guardados.');
            });
          });
        });
        return;
      }
      if (t.closest('.js-ap2-guardar-cuenta')) {
        var rol = d.el.querySelector('.js-ap2-cuenta').elements.rol.value;
        if (rol === tipoDe(p.rol)) { d.cerrar(true); return; }
        U.confirmar({ titulo: '¿Cambiar el tipo de cuenta?', texto: p.nombre + ' pasa a ' + TIPOS.filter(function (k) { return k.v === rol; })[0].t + '.', boton: 'Cambiar' }).then(function (si) {
          if (!si) return;
          api('gestionarCuentaPortal', { operacion: 'actualizar', cuenta_id: p.cuenta_id, rol: rol }).then(function (r) {
            if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo cambiar.', 'error'); return; }
            trasGuardar('Tipo de cuenta cambiado.');
          });
        });
        return;
      }
      if (t.closest('.js-ap2-clave')) {
        U.confirmar({ titulo: '¿Generar una clave temporal nueva?', texto: 'La clave actual de ' + p.nombre + ' deja de servir. La nueva le llegará por correo (' + (p.emails[0] || 'sin correo') + ') y también te la mostraremos.', boton: 'Generar y enviar', peligro: true }).then(function (si) {
          if (!si) return;
          api('gestionarCuentaPortal', { operacion: 'resetear_password', cuenta_id: p.cuenta_id, enviar_correo: true }).then(function (r) {
            if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo generar.', 'error'); return; }
            d.cerrar(true);
            if (window.SigsoAdminV2 && SigsoAdminV2.mostrarClave) SigsoAdminV2.mostrarClave({ usuario: r.data.usuario || p.usuario, password_temporal: r.data.password_temporal, correo: r.data.correo });
            cargar(true);
          });
        });
        return;
      }
      if (t.closest('.js-ap2-activar')) {
        U.confirmar({ titulo: p.activo ? '¿Desactivar la cuenta?' : '¿Activar la cuenta?', texto: p.activo ? p.nombre + ' no podrá entrar. Su historial se conserva.' : p.nombre + ' podrá volver a entrar.', boton: p.activo ? 'Desactivar' : 'Activar', peligro: p.activo }).then(function (si) {
          if (!si) return;
          api('gestionarCuentaPortal', { operacion: 'activar', cuenta_id: p.cuenta_id, activo: !p.activo }).then(function (r) {
            if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo aplicar.', 'error'); return; }
            trasGuardar('Listo.');
          });
        });
      }
    });
    pintarD();
  }

  // --- alta en un paso ----------------------------------------------------------------
  function sugerirUsuario(nombre) {
    var p = norm(nombre).replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
    return p.length ? (p[0][0] + (p[1] || p[0])).slice(0, 30) : '';
  }
  function nuevaPersona() {
    var paso = 0, x = { nombre: '', emails: '', empresa_id: '', cargo: '', jefe: '', plantilla: 'personal', elegidos: DE_TODOS.concat(PLANTILLAS[0].mods), usuario: '', enviar: true };
    var d = U.drawer({ titulo: 'Nueva persona', subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Se crea una vez: ficha, cuenta, jefatura y accesos</span>', cuerpo: '', pie: ' ' });
    d.el.classList.add('ap2-drawer');
    var PASOS = ['Datos', 'Cargo y jefatura', 'Accesos', 'Cuenta'];
    function leer() {
      var f = d.el.querySelector('.js-ap2-alta');
      if (!f) return;
      ['nombre', 'emails', 'empresa_id', 'cargo', 'jefe', 'usuario'].forEach(function (k) { if (f.elements[k]) x[k] = f.elements[k].value.trim(); });
      if (f.elements.enviar) x.enviar = f.elements.enviar.checked;
    }
    function pintarA() {
      var h = '<ol class="ap2-pasos">' + PASOS.map(function (t, i) { return '<li class="' + (i < paso ? 'is-hecho' : i === paso ? 'is-activo' : '') + '">' + (i + 1) + ' · ' + t + '</li>'; }).join('') + '</ol><form class="sx2-form js-ap2-alta" novalidate>';
      if (paso === 0) {
        h += campo('Nombre completo', input('nombre', x.nombre, ' autocomplete="off"')) +
          campo('Correos (separados por coma)', input('emails', x.emails, ' autocomplete="off"'), 'El primero es el principal: ahí le llega la clave.') +
          campo('Empresa (código)', input('empresa_id', x.empresa_id));
      } else if (paso === 1) {
        h += campo('Cargo', input('cargo', x.cargo)) +
          campo('Su jefatura', '<select class="sx2-select" name="jefe">' + opciones(jefesPosibles(''), x.jefe, 'Sin jefatura') + '</select>', 'Con esto aparece en el equipo de su jefatura y en Cumplimiento.');
      } else if (paso === 2) {
        h += campo('Plantilla de su cargo', '<select class="sx2-select js-ap2-alta-plant">' + opciones(PLANTILLAS.map(function (p) { return { v: p.id, t: p.nombre + ' — ' + p.desc }; }), x.plantilla) + '</select>') +
          '<div class="ap2-grilla">' + DE_TODOS.concat(EDITABLES).map(function (k) {
            return '<div class="ap2-grilla__f"><div><b>' + esc(NOMBRE[k]) + '</b></div>' + U.segmento([{ id: '0', texto: 'No ve' }, { id: '1', texto: 'Ve' }], x.elegidos.indexOf(k) !== -1 ? '1' : '0', 'js-ap2-alta-mod" data-mod="' + k) + '</div>';
          }).join('') + '</div><p class="ap2-nota">Inicio lo tiene todo el mundo. Los demás módulos se dan después, en su ficha › Accesos.' + (PLANTILLAS.filter(function (p) { return p.id === x.plantilla; })[0].nota ? ' ' + esc(PLANTILLAS.filter(function (p) { return p.id === x.plantilla; })[0].nota) : '') + '</p>';
      } else {
        if (!x.usuario) x.usuario = sugerirUsuario(x.nombre);
        var pl = PLANTILLAS.filter(function (p) { return p.id === x.plantilla; })[0];
        var jefe = jefesPosibles('').filter(function (o) { return o.v === x.jefe; })[0];
        h += campo('Usuario para entrar', input('usuario', x.usuario, ' maxlength="120" autocomplete="off"'), '3 a 30 caracteres: letras, números, punto o guion. También puede ser su correo.') +
          '<label class="ad2-enviar"><input type="checkbox" name="enviar"' + (x.enviar ? ' checked' : '') + '> <span><strong>Enviarle el usuario y la clave por correo</strong><br><small class="sx2-tenue">Le llega a ' + esc(x.emails.split(/[,;\s]+/)[0] || '—') + ' con el botón para entrar. Al entrar, SIGSO le pide cambiar la clave.</small></span></label>' +
          '<div class="ap2-resumen"><b>Resumen:</b> ' + esc(x.nombre) + (x.cargo ? ' · ' + esc(x.cargo) : '') + ' · jefatura ' + esc(jefe ? jefe.t.split(' · ')[0] : 'ninguna') +
          ' · plantilla ' + esc(pl.nombre) + ' (' + x.elegidos.map(function (k) { return NOMBRE[k]; }).join(', ') + ').</div>';
      }
      h += '<p class="sx2-campo__error js-ap2-error" hidden></p></form>';
      d.cuerpo(h);
      d.el.querySelector('.sx2-drawer__pie').innerHTML = '<span class="sx2-tenue ap2-paso">Paso ' + (paso + 1) + ' de 4</span>' +
        U.boton({ texto: paso ? 'Atrás' : 'Cancelar', clase: paso ? 'js-ap2-atras' : 'js-sx2-drawer-cerrar' }) +
        U.boton({ texto: paso < 3 ? 'Siguiente' : 'Crear persona y cuenta', icono: paso < 3 ? 'derecha' : 'check', variante: 'primario', clase: 'js-ap2-sig' });
      var primero = d.el.querySelector('.js-ap2-alta input:not([disabled]), .js-ap2-alta select');
      if (primero && paso !== 2) primero.focus();
    }
    function error(m) { var e = d.el.querySelector('.js-ap2-error'); e.textContent = m; e.hidden = false; }
    function validar() {
      if (paso === 0) {
        if (!x.nombre) return 'Indica el nombre.';
        var correos = x.emails.split(/[,;\s]+/).filter(Boolean);
        if (!correos.length || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correos[0])) return 'Indica un correo válido.';
        var ya = (datos_.personas || []).filter(function (p) { return correos.some(function (c) { return p.emails.indexOf(c.toLowerCase()) !== -1; }); })[0];
        if (ya) return 'Ese correo ya es de ' + ya.nombre + '. Abre su ficha en vez de crear otra.';
      }
      if (paso === 3 && !/^([a-z0-9._-]{3,30}|[^@\s]+@[^@\s]+\.[^@\s]+)$/i.test(x.usuario)) return 'Usuario inválido: 3 a 30 caracteres, letras, números, punto o guion. También puede ser su correo.';
      return '';
    }
    function crear() {
      var pl = PLANTILLAS.filter(function (p) { return p.id === x.plantilla; })[0];
      var correos = x.emails.split(/[,;\s]+/).filter(Boolean).map(function (c) { return c.toLowerCase(); });
      var b = d.el.querySelector('.js-ap2-sig'); if (b) b.disabled = true;
      api('gestionarCuentaPortal', { operacion: 'crear', usuario: x.usuario, nombre: x.nombre, cargo: x.cargo, emails: correos, empresa_id: x.empresa_id, rol: pl.rol,
        modulos: modulosConEditables(pl.rol === 'ADM' ? ['administracion', 'pausas'] : ['pausas'], x.elegidos), enviar_correo: x.enviar }).then(function (r) {
        if (!r || !r.ok) { if (b) b.disabled = false; return error((r && r.message) || 'No se pudo crear.'); }
        var fin = function () {
          d.cerrar(true);
          if (window.SigsoAdminV2 && SigsoAdminV2.mostrarClave) SigsoAdminV2.mostrarClave({ usuario: r.data.usuario, password_temporal: r.data.password_temporal, correo: r.data.correo });
          cargar(true);
        };
        var extra = Object.keys(pl.niv || {}).filter(function (k) { return k !== 'administracion'; }).map(function (k) { return { modulo: k, nivel: pl.niv[k] }; })
          .concat(DE_TODOS.filter(function (k) { return x.elegidos.indexOf(k) === -1; }).map(function (k) { return { modulo: k, nivel: 0 }; }));
        var niveles = extra.length ? api('guardarAccesosPersona', { cuenta_id: r.data.cuenta_id, cambios: extra }) : Promise.resolve({ ok: true });
        niveles.then(function (rn) {
          if (!rn || !rn.ok) aviso('La cuenta se creó, pero no se pudo aplicar todo lo de la plantilla: ' + ((rn && rn.message) || ''), 'error');
          if (!x.jefe) return fin();
          api('gestionarJefatura', { operacion: 'crear', jefe_email: x.jefe, subordinado_email: correos[0] }).then(function (r2) {
            if (!r2 || !r2.ok) aviso('La cuenta se creó, pero no se pudo asignar la jefatura: ' + ((r2 && r2.message) || ''), 'error');
            fin();
          });
        });
      });
    }
    d.el.addEventListener('change', function (ev) {
      if (ev.target.classList.contains('js-ap2-alta-plant')) {
        x.plantilla = ev.target.value;
        x.elegidos = DE_TODOS.concat(PLANTILLAS.filter(function (p) { return p.id === x.plantilla; })[0].mods);
        pintarA();
      }
    });
    d.el.addEventListener('click', function (ev) {
      var t = ev.target, b;
      if ((b = t.closest('.js-ap2-alta-mod'))) {
        var m = b.getAttribute('data-mod');
        x.elegidos = x.elegidos.filter(function (k) { return k !== m; }); if (b.getAttribute('data-id') === '1') x.elegidos.push(m);
        pintarA(); return;
      }
      if (t.closest('.js-ap2-atras')) { leer(); paso--; pintarA(); return; }
      if (t.closest('.js-ap2-sig')) {
        leer();
        var e = validar(); if (e) return error(e);
        if (paso < 3) { paso++; pintarA(); } else crear();
      }
    });
    d.el.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); var s = d.el.querySelector('.js-ap2-sig'); if (s) s.click(); }
    });
    pintarA();
  }

  // --- eventos de la página -----------------------------------------------------------
  var buscarT_ = null;
  document.addEventListener('click', function (ev) {
    var raiz = document.getElementById('admin-v2');
    if (!raiz || !raiz.contains(ev.target) || !activa() || !datos_) return;
    var t = ev.target, b;
    if ((b = t.closest('.js-ap2-filtro'))) { filtro_ = b.getAttribute('data-f'); if (tab_ === 'plantillas') tab_ = 'lista'; pintar(); return; }
    if ((b = t.closest('.js-ap2-tab'))) { tab_ = b.getAttribute('data-t'); pintar(); return; }
    if (t.closest('.js-ap2-recargar')) { cargar(false); return; }
    if (t.closest('.js-ap2-nueva')) { nuevaPersona(); return; }
    if ((b = t.closest('.js-ap2-celda'))) { cambiarCelda(b.getAttribute('data-id'), b.getAttribute('data-mod')); return; }
    if ((b = t.closest('.js-ap2-fila'))) abrirFicha(b.getAttribute('data-id'));
  });
  // Quién ve qué: un clic lleva la celda al siguiente nivel posible (con confirmación).
  function cambiarCelda(id, modulo) {
    var p = porId(id), a = p && p.accesos[modulo];
    if (!a || !a.op || !a.op.length) return;
    var i = a.op.indexOf(a.n), nv = a.op[(i + 1) % a.op.length];
    if (i === -1) nv = a.op[0];
    U.confirmar({ titulo: '¿' + NOMBRE[modulo] + ': ' + NIV[a.n] + ' → ' + NIV[nv] + '?', texto: p.nombre + '. ' + (DONDE[modulo] || '') + ' Rige desde que confirmas y queda en el historial.', boton: 'Cambiar', peligro: nv < a.n }).then(function (si) {
      if (!si) return;
      api('guardarAccesosPersona', { cuenta_id: id, cambios: [{ modulo: modulo, nivel: nv }] }).then(function (r) {
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo cambiar.', 'error'); return; }
        aviso(p.nombre + ' · ' + textoCambios(r));
        cargar(true);
      });
    });
  }
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('#admin-v2 .js-ap2-fila')) { ev.preventDefault(); ev.target.click(); }
  });
  document.addEventListener('input', function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains('js-ap2-q')) return;
    var v = ev.target.value;
    clearTimeout(buscarT_);
    buscarT_ = setTimeout(function () { q_ = v.trim(); pintar(); }, 200);
  });

  window.SigsoAdminPersonas = {
    // Desde «Cuentas de la plataforma»: la ficha de una persona, directo en Accesos.
    abrirAccesos: function (cuentaId) {
      return api('getPersonasAccesos', {}).then(function (r) {
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo cargar.', 'error'); return; }
        datos_ = r.data;
        abrirFicha(cuentaId, 'accesos');
      });
    },
    // E1.3: 'organigrama' muestra el árbol de jefaturas (Administración › Organización).
    mostrar: function (modo) {
      var antes = modo_;
      modo_ = modo === 'organigrama' ? 'organigrama' : 'personas';
      if (antes !== modo_ && datos_) { turno_++; pintar(); cargar(true); return; }
      cargar(!!datos_ && !!document.getElementById('admin-v2'));
    }
  };
})();
