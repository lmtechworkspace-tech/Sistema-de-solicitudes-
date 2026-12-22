/**
 * migracion-trabajadores-v2.js — Control de trabajadores de la Migración GDE (21-12-2026).
 *
 * Vive dentro del Dpto. de Plataformas (depto-plataformas-v2.js llama a SigsoMigTrab.montar).
 *   Panel · Empresas (ficha: Trabajadores, Consultas, Fuera de planilla, Historial) · Día a día ·
 *   Qué hago si… · Equipo. Supervisión ve todo; quien revisa, solo sus empresas; el resto del
 *   departamento, el avance sin personas. Los permisos los decide backend/logica/migracionTrabajadores.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var raiz_ = null, ctx_ = {}, p_ = null, emp_ = null, vista_ = 'panel', tab_ = 'filas', filtro_ = '', busca_ = '', filtroEmp_ = '', buscaEmp_ = '', buscaGuia_ = '', turno_ = 0, tb_ = null;
  var TONO = { SIN_REVISAR: 'neutro', POR_HACER: 'alerta', POR_CONSULTAR: 'critico', ESPERANDO: 'info', HECHO: 'ok', CORRECTO: 'ok' };
  var TONO_E = { SIN_PLANILLA: 'neutro', SIN_EMPEZAR: 'neutro', EN_CURSO: 'alerta', ESPERANDO: 'info', EN_REVISION: 'primario', POR_CERRAR: 'primario', CERRADA: 'ok' };
  var TONO_C = { POR_ENVIAR: 'alerta', ENVIADA: 'info', RESPONDIDA: 'primario', APLICADA: 'ok', ANULADA: 'neutro' };
  var TONO_P = { URGENTE: 'critico', ALTA: 'alerta', MEDIA: 'neutro', BAJA: 'neutro' };

  // Las reglas del manual y las que se agregaron para lo que el manual no resuelve.
  var GUIA = [
    ['No está en GDE y tengo sus datos', 'Ingresarla. En el paso 5, «Modo de Firma» va en «Solo asignar en sistema (Personal activo)».', 1],
    ['Faltan datos personales', 'Usar el relleno: nacimiento 09-09-1999, nacionalidad Chilena, estado civil Soltero, dirección PENDIENTE, email pendiente@gmail.com, teléfono 9999999.', 1],
    ['Falta la cuenta bancaria', 'Banco Estado, Cuenta Vista, RUT sin dígito verificador.', 1],
    ['Falta AFP, salud, sueldo o cargo', 'No ingresar. Crear la consulta y dejar «Por consultar».', 0],
    ['No está y la planilla dice que terminó', 'Pedir lo que falte, ingresar y después finiquitar con la fecha y causal de la planilla.', 0],
    ['Está activa y la planilla trae finiquito', 'Revisar que la fecha sea posterior al inicio del contrato. Con autorización, finiquitar con esa fecha y causal.', 1],
    ['El finiquito es anterior al contrato activo', 'No finiquitar: puede ser la fecha de un contrato antiguo. Preguntar.', 0],
    ['La planilla dice «Sin ingreso»', 'Con autorización, Acciones → «Sin ingreso».', 1],
    ['Está en otro centro', 'Si es el mismo contrato, pedir autorización para «Traslado». Si son dos contratos, falta cerrar uno y cargar el otro.', 0],
    ['Está finiquitada y vuelve a trabajar', 'No crear ficha. Usar «Activar personal» y cargar el contrato nuevo. La primera vez se hace con la supervisión.', 0],
    ['Aparece dos veces en la planilla', 'Son dos contratos. Buscar ambos en «Historial» de GDE y tratar cada fila por separado.', 0],
    ['GDE dice que el RUT ya existe', 'No cambiar ningún número. Buscar por nombre y avisar.', 0],
    ['El plazo venció y sigue activa', 'Preguntar si se renovó o terminó. Es urgente: si la persona sigue trabajando, el contrato puede pasar a indefinido.', 0],
    ['El tipo de contrato no coincide', 'No cambiarlo. Preguntar cuál es el correcto y desde cuándo.', 0],
    ['El sueldo no coincide', 'Usar el de la planilla. Si es menor que el mínimo o que el de GDE, preguntar antes.', 0],
    ['La ficha dice 44 horas', 'El máximo legal es 42 desde el 26-04-2026. Anotarlo y hacer una sola consulta por empresa.', 0],
    ['Está en GDE y no en la planilla', 'No tocarla. Anotarla en «Fuera de planilla».', 1],
    ['Me equivoqué al guardar en GDE', 'Detenerse, no intentar arreglarlo y avisar de inmediato. Anotar qué se cambió.', 0]
  ];
  var FIJARSE = { nombre: 'Letra por letra, con el dígito verificador.', centro: 'Que sea la misma obra. A veces solo cambia el nombre.', tipo: '«Indef» es Indefinido; con fecha, Plazo fijo con esa misma fecha.', fecha: 'La ficha y el «Historial» deben decir lo mismo.',
    sueldo: 'El monto exacto.', cargo: 'Si la planilla no lo trae, preguntar.', afp: 'Que estén llenas.', cuenta: 'Solo números. La Cuenta RUT va sin dígito verificador.' };

  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) { return { ok: false, message: (e && e.message) || 'No se pudo conectar.' }; });
  }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
  function sup() { return !!(p_ && p_.yo && p_.yo.rol === 'SUPERVISOR'); }
  function cat(l, k) { var x = (p_.cat[l] || []).filter(function (y) { return y.id === k; })[0]; return x ? x.nombre : (k || '—'); }
  function f_(iso) { return iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4) : (iso || ''); }
  function hora_(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); }
  function plata(n) { return Number(n) ? '$' + Number(n).toLocaleString('es-CL') : ''; }
  function num(n) { return 'C-' + String(n).padStart(3, '0'); }
  function cuantas(n, uno, varias) { return n + ' ' + (n === 1 ? uno : varias); }
  function quien(email) { var x = (p_.equipo || []).filter(function (e) { return e.usuario_email === email; })[0]; return x ? x.nombre : (email || '—'); }
  function ops(lista, sel, vacio) {
    return (vacio !== undefined ? '<option value="">' + U.esc(vacio) + '</option>' : '') + lista.map(function (o) { return '<option value="' + U.esc(o.id) + '"' + (o.id === sel ? ' selected' : '') + '>' + U.esc(o.nombre) + '</option>'; }).join('');
  }
  function personasOps(sel) { return ops(p_.equipo.map(function (e) { return { id: e.usuario_email, nombre: e.nombre }; }), sel); }
  function tabla(cabs, filas, vacio) {
    return '<div class="bb-tabla-caja"><table class="bb-tabla mt-tabla"><thead><tr>' + cabs.map(function (h) { return '<th>' + U.esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (filas || '<tr><td colspan="' + cabs.length + '" class="sx2-tenue">' + U.esc(vacio || 'Nada todavía.') + '</td></tr>') + '</tbody></table></div>';
  }
  function area(n, v, filas, ph) { return '<textarea class="sx2-input" name="' + n + '" rows="' + (filas || 2) + '" maxlength="2000" placeholder="' + U.esc(ph || '') + '">' + U.esc(v || '') + '</textarea>'; }
  function entrada(n, v, mas) { return '<input class="sx2-input" name="' + n + '" value="' + U.esc(v === undefined || v === null ? '' : v) + '" ' + (mas || '') + ' />'; }
  function plazoTxt(x) { return x < 0 ? 'Venció hace ' + cuantas(-x, 'día', 'días') : x === 0 ? 'Vence hoy' : 'Vence en ' + cuantas(x, 'día', 'días'); }

  // --- Carga ------------------------------------------------------------------------------------
  function montar(el, ctx) {
    raiz_ = el; ctx_ = ctx || {};
    if (!ctx_.entra) { el.innerHTML = vAvance(); U.animar(el); return; }
    if (p_) pintar(); else el.innerHTML = cab() + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
    cargar();
  }
  function cargar() {
    var t = ++turno_;
    return Promise.all([api('getMigTrabPanel'), emp_ ? api('getMigTrabEmpresa', { empresa_id: emp_.empresa.empresa_id }) : null]).then(function (r) {
      if (t !== turno_ || !raiz_ || !raiz_.isConnected) return;
      if (!r[0] || !r[0].ok) { raiz_.innerHTML = cab() + U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'No se pudo abrir', texto: (r[0] && r[0].message) || 'Inténtalo de nuevo.' }) }); return; }
      p_ = r[0].data;
      if (r[1]) emp_ = r[1].ok ? r[1].data : null;
      if (!p_.yo.rol) vista_ = 'equipo';
      pintar();
    });
  }
  function abrirEmpresa(id, tab, fila) {
    return api('getMigTrabEmpresa', { empresa_id: id }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo abrir.', 'error'); return; }
      emp_ = r.data; vista_ = 'empresas'; tab_ = tab || 'filas'; filtro_ = ''; busca_ = '';
      pintar(); window.scrollTo(0, 0);
      if (fila) fFila(filaDe(fila));
    });
  }
  function filaDe(id) { return emp_.filas.filter(function (f) { return f.fila_id === id; })[0]; }
  function hacer(accion, d, msg) { return api(accion, d).then(function (r) { if (r && r.ok) { if (msg) aviso(msg); return cargar().then(function () { return r; }); } aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; }); }
  function cerrarDrawer() { var x = document.querySelector('.sx2-drawer .js-sx2-drawer-cerrar'); if (x) x.click(); }

  // --- Marco -------------------------------------------------------------------------------------
  function cab(titulo, sub, acc) {
    return '<header class="sx2-cabecera dp-cab"><div class="sx2-cabecera__txt"><h1>' + U.esc(titulo || 'Control de trabajadores') + '</h1><span class="dp-sub">' + U.esc(sub || 'Cada persona de la planilla, comparada con su ficha de GDE.') + '</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acc || '') + '</div></header>';
  }
  function pintar() {
    if (!raiz_) return;
    var h;
    if (!p_.yo.rol) h = cab() + vEquipo();
    else if (emp_) h = vEmpresa();
    else {
      var acc = sup() ? U.boton({ texto: 'Cargar archivo', icono: 'subir', clase: 'js-mt-importar' }) + U.boton({ texto: 'Asignar empresas', icono: 'nueva', variante: 'primario', clase: 'js-mt-repartir' })
        : U.boton({ texto: 'Cierre del día', icono: 'documento', variante: 'primario', clase: 'js-mt-dia' });
      var vs = [{ id: 'panel', texto: sup() ? 'Panel' : 'Mi día' }, { id: 'empresas', texto: sup() ? 'Empresas' : 'Mis empresas' }, { id: 'dias', texto: 'Día a día' }, { id: 'guia', texto: 'Qué hago si…' }].concat(p_.yo.da_acceso ? [{ id: 'equipo', texto: 'Equipo' }] : []);
      h = cab('', '', acc) + '<div class="mt-nav">' + U.segmento(vs, vista_, 'js-mt-vista') + '</div>' +
        (vista_ === 'empresas' ? vEmpresas() : vista_ === 'dias' ? vDias() : vista_ === 'guia' ? vGuia() : vista_ === 'equipo' ? vEquipo() : vPanel());
    }
    raiz_.innerHTML = h;
    U.animar(raiz_);
  }

  // --- Quien no está en el control: solo el avance ------------------------------------------------
  function vAvance() {
    var a = ctx_.avance || { empresas: [], total: 0, cerradas: 0 };
    var N = { SIN_PLANILLA: 'Falta la planilla', SIN_EMPEZAR: 'Sin empezar', EN_CURSO: 'En curso', ESPERANDO: 'Esperando respuesta', EN_REVISION: 'Lista para revisar', POR_CERRAR: 'Lista para cerrar', CERRADA: 'Cerrada' };
    return cab('Control de trabajadores', 'Avance por empresa. Los datos de las personas los ve solo el equipo de este control.') +
      U.card({ sinRelleno: true, titulo: a.cerradas + ' de ' + a.total + ' empresas cerradas', icono: 'empresa', cuerpo: tabla(['Empresa', 'Avance', 'Estado'], a.empresas.map(function (e) {
        return '<tr><td><b>' + U.esc(e.nombre) + '</b></td><td class="mt-avance">' + U.barra(e.pct) + '<span>' + e.listas + ' de ' + e.total + '</span></td><td>' + U.badge(N[e.estado], TONO_E[e.estado]) + '</td></tr>';
      }).join(''), 'Todavía no hay empresas asignadas.') });
  }

  // --- Panel / Mi día -------------------------------------------------------------------------------
  function vPanel() {
    var t = p_.total;
    if (!t.empresas) return U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: sup() ? 'Todavía no hay empresas' : 'No tienes empresas asignadas', texto: sup() ? 'Asigna las empresas o carga el archivo con lo ya revisado.' : 'Cuando te asignen una, aparece aquí.' }) });
    var k = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 1, icono: 'empresa', etiqueta: 'Empresas cerradas', valor: t.cerradas, unidad: 'de ' + t.empresas, tono: 'ok', progreso: t.empresas ? t.cerradas * 100 / t.empresas : 0, filtro: 'emp:' }) +
      U.kpi({ i: 2, icono: 'equipo', etiqueta: 'Trabajadores listos', valor: t.listas, unidad: 'de ' + t.filas, tono: 'info', progreso: t.filas ? t.listas * 100 / t.filas : 0, filtro: 'emp:' }) +
      U.kpi({ i: 3, icono: 'alerta', etiqueta: 'Contratos vencidos', valor: t.vencidos, tono: t.vencidos ? 'critico' : 'neutro' }) +
      U.kpi({ i: 4, icono: 'reloj', etiqueta: 'Empresas atrasadas', valor: t.atrasadas, tono: t.atrasadas ? 'critico' : 'neutro', filtro: 'emp:ATRASADA' }) + '</div>';
    var TIPO = { AUTORIZAR: ['Autorizar', 'alerta'], REVISAR: ['Revisar', 'primario'], CERRAR: ['Cerrar', 'ok'], DEVUELTA: ['Devuelta', 'critico'], AUTORIZADA: ['Autorizada', 'ok'], RECHAZADA: ['No autorizada', 'critico'], EMPRESA_DEVUELTA: ['Empresa devuelta', 'critico'] };
    var dec = p_.decidir.map(function (d) {
      return item(U.badge(TIPO[d.tipo][0], TIPO[d.tipo][1]), d.nombre || d.empresa, (d.nombre ? d.empresa + ' · ' : '') + (d.texto || ''), { emp: d.empresa_id, fila: d.fila_id || '' });
    }).join('');
    var TC = { ENVIAR: ['Enviar hoy', 'critico'], INSISTIR: ['Insistir', 'alerta'], APLICAR: ['Aplicar en GDE', 'primario'] };
    var cons = p_.consultas.map(function (c) { return item(U.badge(TC[c.tipo][0], TC[c.tipo][1]), num(c.numero) + ' · ' + c.asunto, c.empresa + (c.tipo === 'INSISTIR' ? ' · ' + cuantas(c.esperando, 'día hábil', 'días hábiles') + ' sin respuesta' : ''), { emp: c.empresa_id, tab: 'consultas' }); }).join('');
    var venc = p_.vencimientos.slice(0, 40).map(function (v) { return item(U.badge(plazoTxt(v.faltan), v.faltan < 0 ? 'critico' : 'alerta'), v.nombre, v.empresa + ' · ' + f_(v.fin) + ' · ' + cat('estados', v.estado), { emp: v.empresa_id, fila: v.fila_id }); }).join('');
    var av = p_.avance.map(function (a) {
      return '<tr><td><b>' + U.esc(a.nombre) + '</b></td><td>' + a.cerradas + ' de ' + a.empresas + (a.atrasadas ? ' ' + U.badge(cuantas(a.atrasadas, 'atrasada', 'atrasadas'), 'critico') : '') + '</td><td class="mt-avance">' + U.barra(a.filas ? a.listas * 100 / a.filas : 0) + '<span>' + a.listas + ' de ' + a.filas + '</span></td>' +
        '<td>' + a.sin_revisar + '</td><td>' + a.por_hacer + '</td><td>' + a.por_consultar + '</td><td>' + (a.incompletas ? U.badge(a.incompletas, 'alerta') : '0') + '</td></tr>';
    }).join('');
    return k + '<div class="mt-dos">' +
      U.card({ i: 5, titulo: sup() ? 'Espera tu decisión' : 'Para resolver', icono: 'campana', sub: String(p_.decidir.length), sinRelleno: true, cuerpo: lista(dec, sup() ? 'Nada espera tu decisión.' : 'No tienes nada devuelto ni autorizado por hacer.') }) +
      U.card({ i: 6, titulo: 'Consultas a las empresas', icono: 'correo', sub: String(p_.consultas.length), sinRelleno: true, cuerpo: lista(cons, 'Ninguna urgente, por insistir ni por aplicar.') }) + '</div>' +
      U.card({ i: 7, titulo: 'Contratos vencidos o por vencer', icono: 'reloj', sub: String(p_.vencimientos.length), sinRelleno: true, cuerpo: lista(venc, 'Ninguno vence en los próximos 10 días.') }) +
      U.card({ i: 8, titulo: sup() ? 'Por persona' : 'Mi avance', icono: 'equipo', sinRelleno: true, cuerpo: tabla(['Persona', 'Empresas cerradas', 'Trabajadores listos', 'Sin revisar', 'Por hacer', 'Por consultar', 'Incompletos'], av, 'Agrega a quienes revisan en «Equipo».') });
  }
  function item(b, t, s, d) {
    return '<li><button type="button" class="mt-item js-mt-ir"' + U.datos(d) + '><span class="mt-item__b">' + b + '</span><span class="mt-item__t"><b>' + U.esc(t) + '</b><span class="sx2-tenue">' + U.esc(s) + '</span></span>' + U.ico('derecha', 14) + '</button></li>';
  }
  function lista(h, vacio) { return h ? '<ul class="mt-lista">' + h + '</ul>' : '<p class="sx2-tenue mt-nada">' + U.esc(vacio) + '</p>'; }

  // --- Empresas ---------------------------------------------------------------------------------------
  function vEmpresas() {
    var q = buscaEmp_.toLowerCase();
    var es = p_.empresas.filter(function (e) {
      if (filtroEmp_ === 'ATRASADA' ? !e.atrasada : filtroEmp_ && e.estado !== filtroEmp_) return false;
      return !q || (e.nombre + ' ' + e.rut + ' ' + quien(e.responsable_email)).toLowerCase().indexOf(q) !== -1;
    });
    var chips = [{ id: '', nombre: 'Todas' }, { id: 'ATRASADA', nombre: 'Atrasadas' }].concat(p_.cat.estado_empresa).map(function (x) {
      var n = p_.empresas.filter(function (e) { return !x.id || (x.id === 'ATRASADA' ? e.atrasada : e.estado === x.id); }).length;
      return n || !x.id || filtroEmp_ === x.id ? U.chip({ texto: x.nombre, n: n, activo: filtroEmp_ === x.id, clase: 'js-mt-femp', datos: { id: x.id } }) : '';
    }).join('');
    var filas = es.map(function (e) {
      return '<tr class="mt-clic js-mt-empresa" tabindex="0" data-id="' + U.esc(e.empresa_id) + '"><td><b>' + U.esc(e.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(e.rut || 'sin RUT') + '</span></td>' + (sup() ? '<td>' + U.esc(quien(e.responsable_email)) + '</td>' : '') +
        '<td class="mt-nowrap">' + U.esc(f_(e.limite) || '—') + (e.atrasada ? ' ' + U.badge('Atrasada', 'critico') : '') + '</td><td class="mt-avance">' + U.barra(e.pct) + '<span>' + e.listas + ' de ' + e.total + '</span></td>' +
        '<td>' + (e.vencidos ? U.badge(e.vencidos, 'critico') : '0') + '</td><td>' + e.consultas_abiertas + '</td><td>' + U.badge(cat('estado_empresa', e.estado), TONO_E[e.estado]) + '</td></tr>';
    }).join('');
    return '<div class="mt-barra"><input type="search" class="sx2-input js-mt-buscar" data-k="emp" placeholder="Buscar empresa…" aria-label="Buscar empresa" value="' + U.esc(buscaEmp_) + '" /><div class="sx2-chips">' + chips + '</div>' +
      (sup() && p_.empresas.length ? U.boton({ texto: 'Descargar respaldo', icono: 'descargar', sm: true, clase: 'js-mt-exportar', datos: { id: '' } }) : '') + '</div>' +
      U.card({ sinRelleno: true, cuerpo: tabla(['Empresa'].concat(sup() ? ['Responsable'] : [], ['Fecha límite', 'Trabajadores listos', 'Vencidos', 'Consultas', 'Estado']), filas, 'Ninguna empresa con ese filtro.') });
  }
  function vEmpresa() {
    var e = emp_.empresa, cerrada = e.estado === 'CERRADA', acc = '';
    if (sup()) {
      acc += U.boton({ texto: 'Editar', icono: 'editar', clase: 'js-mt-emp-editar' }) + U.boton({ texto: 'Respaldo', icono: 'descargar', clase: 'js-mt-exportar', datos: { id: e.empresa_id } });
      if (cerrada) acc += U.boton({ texto: 'Reabrir', icono: 'reloj', clase: 'js-mt-emp-dec', datos: { accion: 'REABRIR' } });
      else if (e.total) acc += U.boton({ texto: 'Devolver', icono: 'izquierda', clase: 'js-mt-emp-dec', datos: { accion: 'DEVOLVER' } }) + U.boton({ texto: 'Cerrar empresa', icono: 'candado', variante: 'primario', clase: 'js-mt-emp-dec', datos: { accion: 'CERRAR' }, deshabilitado: e.estado !== 'POR_CERRAR' });
    }
    if (!cerrada && !e.total) acc += U.boton({ texto: 'Cargar planilla', icono: 'subir', variante: 'primario', clase: 'js-mt-planilla' });
    var h = '<button type="button" class="sx2-enlace js-mt-volver">' + U.ico('izquierda', 14) + (sup() ? 'Empresas' : 'Mis empresas') + '</button>' +
      cab(e.nombre, [e.rut || 'Sin RUT', quien(e.responsable_email), e.limite ? 'límite ' + f_(e.limite) : ''].filter(Boolean).join(' · '), acc);
    var muestra = !e.falta.length && !cerrada ? (e.aprobadas < e.muestra ? 'La supervisión tiene que aprobar ' + cuantas(e.muestra - e.aprobadas, 'fila', 'filas') + ' de muestra.' : 'Solo falta que la supervisión la cierre.') : '';
    h += '<section class="mt-estado sx2-tono-' + TONO_E[e.estado] + '"><div>' + U.badge(cat('estado_empresa', e.estado), TONO_E[e.estado]) + (e.atrasada ? ' ' + U.badge('Atrasada', 'critico') : '') +
      '<b>' + e.listas + ' de ' + e.total + ' trabajadores listos</b></div>' + U.barra(e.pct, 'ok') +
      (cerrada ? '<p>Cerrada el ' + U.esc(hora_(e.cerrada_en)) + ' por ' + U.esc(quien(e.cerrada_por)) + '.</p>' : e.falta.length ? '<p>Para cerrarla falta:</p><ul>' + e.falta.map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' : '<p>' + muestra + '</p>') +
      (e.decision === 'DEVUELTA' && !cerrada ? '<div class="mt-nota mt-nota--critico"><b>Devuelta por la supervisión:</b> ' + U.esc(e.decision_obs) + (sup() ? '' : ' ' + U.boton({ texto: 'Ya lo corregí', sm: true, clase: 'js-mt-corregida' })) + '</div>' : '') +
      (e.nota ? '<p class="mt-nota">' + U.esc(e.nota) + '</p>' : '') + '</section>';
    h += '<div class="mt-nav">' + U.segmento([{ id: 'filas', texto: 'Trabajadores (' + e.total + ')' }, { id: 'consultas', texto: 'Consultas (' + emp_.consultas.length + ')' }, { id: 'fuera', texto: 'Fuera de planilla (' + emp_.fuera.length + ')' }, { id: 'historial', texto: 'Historial' }], tab_, 'js-mt-tab') + '</div>';
    return h + (tab_ === 'consultas' ? tConsultas(cerrada) : tab_ === 'fuera' ? tFuera(cerrada) : tab_ === 'historial' ? tHistorial() : tFilas(cerrada));
  }
  function tFilas(cerrada) {
    var todas = emp_.filas, q = busca_.toLowerCase();
    if (!todas.length) return U.card({ cuerpo: U.vacio({ icono: 'tabla', titulo: 'Falta la planilla', texto: 'Cópiala desde Excel con los títulos y pégala en «Cargar planilla».' }) });
    var pasa = { INCOMPLETA: function (f) { return f.estado !== 'SIN_REVISAR' && f.falta.length; }, PLAZO: function (f) { return f.plazo && f.plazo.tipo; }, AUT: function (f) { return f.aut === 'PEDIDA'; }, DEVUELTA: function (f) { return f.decision === 'DEVUELTA'; } };
    var chips = [{ id: '', nombre: 'Todos' }].concat(p_.cat.estados, [{ id: 'INCOMPLETA', nombre: 'Incompletos' }, { id: 'PLAZO', nombre: 'Con aviso de plazo' }, { id: 'AUT', nombre: 'Por autorizar' }, { id: 'DEVUELTA', nombre: 'Devueltos' }]).map(function (x) {
      var n = todas.filter(function (f) { return !x.id || (pasa[x.id] ? pasa[x.id](f) : f.estado === x.id); }).length;
      return n || filtro_ === x.id ? U.chip({ texto: x.nombre, n: n, activo: filtro_ === x.id, clase: 'js-mt-ffila', datos: { id: x.id } }) : '';
    }).join('');
    var ver = todas.filter(function (f) {
      if (filtro_ && !(pasa[filtro_] ? pasa[filtro_](f) : f.estado === filtro_)) return false;
      return !q || (f.nombre + ' ' + f.planilla.rut + f.planilla.dv + ' ' + f.planilla.rut + '-' + f.planilla.dv + ' ' + f.planilla.cc).toLowerCase().indexOf(q) !== -1;
    });
    var filas = ver.map(function (f) {
      var avisos = f.avisos.map(function (a) { return U.badge(a, a === 'RUT no válido' ? 'critico' : 'alerta', true); });
      if (f.plazo && f.plazo.tipo) avisos.unshift(U.badge(plazoTxt(f.plazo.faltan), f.plazo.tipo === 'VENCIDO' ? 'critico' : 'alerta', true));
      if (f.aut === 'PEDIDA') avisos.push(U.badge('Por autorizar', 'alerta', true)); if (f.aut === 'AUTORIZADA' && f.estado === 'POR_HACER') avisos.push(U.badge('Autorizada', 'ok', true)); if (f.aut === 'RECHAZADA') avisos.push(U.badge('No autorizada', 'critico', true));
      if (f.decision === 'DEVUELTA') avisos.push(U.badge('Devuelta', 'critico', true)); if (f.decision === 'APROBADA') avisos.push(U.badge('Aprobada', 'ok', true));
      return '<tr class="mt-clic js-mt-fila" tabindex="0" data-id="' + U.esc(f.fila_id) + '"><td class="mt-persona"><b>' + U.esc(f.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(f.planilla.rut + '-' + f.planilla.dv) + '</span></td><td>' + U.esc(f.planilla.cc || '—') + '</td>' +
        '<td class="mt-largo">' + (U.esc(f.hallazgo) || '<span class="sx2-tenue">—</span>') + '</td><td class="mt-largo">' + (U.esc(f.estado === 'HECHO' ? f.hecho : f.hacer) || '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td>' + U.badge(cat('estados', f.estado), TONO[f.estado]) + (f.estado !== 'SIN_REVISAR' && f.falta.length ? '<span class="mt-falta">Falta: ' + U.esc(f.falta.join(', ')) + '</span>' : '') + (avisos.length ? '<span class="mt-avisos">' + avisos.join('') + '</span>' : '') + '</td></tr>';
    }).join('');
    return '<div class="mt-barra"><input type="search" class="sx2-input js-mt-buscar" data-k="fila" placeholder="Buscar por nombre, RUT o centro…" aria-label="Buscar trabajador" value="' + U.esc(busca_) + '" /><div class="sx2-chips">' + chips + '</div>' +
      (cerrada ? '' : U.boton({ texto: 'Agregar filas', icono: 'nueva', sm: true, clase: 'js-mt-planilla' })) + '</div>' +
      U.card({ sinRelleno: true, cuerpo: tabla(['Trabajador', 'Centro', 'Qué se encontró', 'Qué hacer o qué se hizo', 'Estado y avisos'], filas, 'Nadie con ese filtro.') });
  }
  function tConsultas(cerrada) {
    var nom = {}; emp_.filas.forEach(function (f) { nom[f.fila_id] = f.nombre; });
    return (cerrada ? '' : '<div class="mt-barra"><span class="sx2-tenue mt-crece">Una consulta por tema, con todas las personas juntas. Se envía desde tu correo y aquí se anota.</span>' + U.boton({ texto: 'Nueva consulta', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-mt-cons-nueva' }) + '</div>') +
      (emp_.consultas.length ? emp_.consultas.map(function (c, i) {
        var b = [], bt = function (t, a, v) { return U.boton({ texto: t, sm: true, variante: v, clase: 'js-mt-cons', datos: { id: c.consulta_id, accion: a } }); };
        if (!cerrada) {
          if (c.estado === 'POR_ENVIAR') b = [bt('Copiar texto', 'COPIAR'), U.boton({ texto: 'Editar', sm: true, variante: 'fantasma', clase: 'js-mt-cons-editar', datos: { id: c.consulta_id } }), bt(c.interna ? 'Ya la pregunté' : 'Ya la envié', 'ENVIAR', 'primario')];
          if (c.estado === 'ENVIADA') b = [bt('Copiar texto', 'COPIAR'), bt('Insistí hoy', 'INSISTIR'), bt('Registrar respuesta', 'RESPONDER', 'primario')];
          if (c.estado === 'RESPONDIDA') b = [bt('Ya está en GDE', 'APLICAR', 'primario')];
          if (c.abierta) b.push(bt('Anular', 'ANULAR', 'fantasma'));
        }
        return U.card({ i: i, titulo: num(c.numero) + ' · ' + c.asunto, cuerpo: '<div class="mt-cons"><p class="mt-linea">' + U.badge(cat('consulta', c.estado), TONO_C[c.estado]) + ' ' + U.badge(cat('prioridades', c.prioridad), TONO_P[c.prioridad], true) + (c.interna ? ' ' + U.badge('Interna: no va a la empresa', 'info', true) : '') +
          (c.insistir ? ' ' + U.badge('Insistir: ' + cuantas(c.esperando, 'día hábil', 'días hábiles') + ' sin respuesta', 'alerta', true) : '') + '</p><p class="mt-texto">' + U.esc(c.texto) + '</p>' +
          '<p class="sx2-tenue">' + U.esc(c.filas.map(function (x) { return nom[x]; }).filter(Boolean).join(', ') || c.personas || 'Sin personas asociadas') + (c.enviada_en ? ' · enviada el ' + U.esc(hora_(c.enviada_en)) + ' por ' + U.esc(quien(c.enviada_por)) : '') + '</p>' +
          (c.respuesta ? '<div class="mt-nota"><b>Respuesta:</b> ' + U.esc(c.respuesta) + '</div>' : '') + (b.length ? '<div class="dp-acciones">' + b.join('') + '</div>' : '') + '</div>' });
      }).join('') : U.card({ cuerpo: U.vacio({ icono: 'correo', titulo: 'Sin consultas', texto: 'Cuando falte un dato, se pregunta aquí.' }) }));
  }
  function tFuera(cerrada) {
    var e = emp_.empresa, l = e.listado;
    return '<div class="mt-barra"><span class="mt-crece">¿Hay personas activas en GDE que no están en la planilla? <b>' + U.esc(cat('listado', l)) + '</b></span>' +
      (cerrada ? '' : (emp_.fuera.length ? (l === 'ENTREGADO' ? '' : U.boton({ texto: 'La lista está completa', icono: 'check', sm: true, clase: 'js-mt-listado', datos: { v: 'ENTREGADO' } })) : l === 'NO_HAY' ? '' : U.boton({ texto: 'No hay nadie', icono: 'check', sm: true, clase: 'js-mt-listado', datos: { v: 'NO_HAY' } })) +
        U.boton({ texto: 'Agregar persona', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-mt-fuera-nueva' })) + '</div>' +
      U.card({ sinRelleno: true, cuerpo: tabla(['Persona', 'Centro', 'Estado en GDE', 'Observación', 'Estado', ''], emp_.fuera.map(function (x) {
        return '<tr><td><b>' + U.esc(x.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(x.rut) + '</span></td><td>' + U.esc(x.centro) + '</td><td>' + U.esc(x.est_gde) + '</td><td class="mt-largo">' + U.esc(x.resultado || x.observacion) + '</td><td>' + U.badge(cat('fuera', x.estado), x.estado === 'RESUELTA' ? 'ok' : x.estado === 'INFORMADA' ? 'info' : 'alerta') + '</td>' +
          '<td>' + (cerrada ? '' : U.boton({ texto: 'Editar', sm: true, variante: 'fantasma', clase: 'js-mt-fuera', datos: { id: x.fuera_id } })) + '</td></tr>';
      }).join(''), 'Nadie anotado.') });
  }
  function tHistorial() {
    var A = { ASIGNADA: 'Asignada', EMPRESA: 'Datos de la empresa', PLANILLA: 'Planilla', FILA: 'Ficha', AUTORIZADA: 'Autorizada', RECHAZADA: 'No autorizada', APROBADA: 'Aprobada', DEVUELTA: 'Devuelta', QUITADA: 'Fila quitada', CONSULTA: 'Consulta', FUERA: 'Fuera de planilla', CERRADA: 'Empresa cerrada', EMPRESA_DEVUELTA: 'Empresa devuelta', REABIERTA: 'Empresa reabierta', CORREGIDA: 'Corregida', RESPALDO: 'Respaldo descargado', CARGA: 'Carga inicial' };
    return U.card({ sinRelleno: true, cuerpo: tabla(['Cuándo', 'Quién', 'Qué', 'Detalle'], emp_.historial.map(function (h) {
      return '<tr><td class="mt-nowrap">' + U.esc(hora_(h.fecha)) + '</td><td>' + U.esc(h.quien) + '</td><td>' + U.esc(A[h.accion] || h.accion) + '</td><td class="mt-largo">' + (h.persona ? '<b>' + U.esc(h.persona) + '</b> ' : '') + U.esc(h.texto) + '</td></tr>';
    }).join('')) });
  }

  // --- Día a día, guía y equipo -------------------------------------------------------------------------
  function vDias() {
    return U.card({ sinRelleno: true, titulo: 'Últimas dos semanas', icono: 'calendario', cuerpo: tabla(['Día', 'Persona', 'Empresas asignadas', 'Trabajadores revisados', 'Gestiones en GDE', 'Consultas enviadas', 'Cierre del día'], p_.dias.map(function (d) {
      return '<tr><td class="mt-nowrap">' + U.esc(f_(d.fecha)) + '</td><td>' + U.esc(d.nombre) + '</td><td>' + d.asignadas + '</td><td>' + d.revisadas + '</td><td>' + d.gestiones + '</td><td>' + d.consultas + '</td><td class="mt-largo">' + (U.esc(d.nota) || '<span class="sx2-tenue">Sin nota</span>') + '</td></tr>';
    }).join(''), 'Todavía no hay movimientos.') });
  }
  function guiaHtml(q) {
    q = (q || '').toLowerCase();
    var g = GUIA.filter(function (x) { return !q || (x[0] + ' ' + x[1]).toLowerCase().indexOf(q) !== -1; });
    return g.length ? '<dl class="mt-guia">' + g.map(function (x) { return '<div><dt>' + U.esc(x[0]) + ' ' + U.badge(x[2] ? 'Manual' : 'Regla nueva', x[2] ? 'info' : 'neutro', true) + '</dt><dd>' + U.esc(x[1]) + '</dd></div>'; }).join('') + '</dl>' : '<p class="sx2-tenue">No hay una regla para eso. Pregunta a la supervisión antes de hacerlo.</p>';
  }
  function vGuia() {
    return U.card({ titulo: 'Lo más importante', icono: 'escudo', cuerpo: '<ul class="mt-reglas"><li><b>Buscar siempre dos veces:</b> por RUT y por nombre.</li><li><b>No crear una ficha si la persona ya existe,</b> aunque figure finiquitada o en otro centro.</li><li><b>No inventar.</b> AFP, salud, sueldo, cargo y fechas de contrato se preguntan.</li>' +
      '<li><b>Pedir autorización antes de</b> finiquitar, marcar «Sin ingreso», trasladar, activar personal o cambiar un RUT.</li><li><b>Volver a abrir la ficha en GDE</b> después de cada gestión y confirmar que quedó guardada.</li><li><b>Nunca enviar usuarios ni contraseñas.</b></li></ul>' }) +
      '<div class="mt-barra"><input type="search" class="sx2-input js-mt-buscar" data-k="guia" placeholder="Busca tu caso: finiquito, sueldo, otro centro…" aria-label="Buscar un caso" value="' + U.esc(buscaGuia_) + '" /></div>' + U.card({ titulo: 'Qué hago si…', icono: 'bombilla', cuerpo: guiaHtml(buscaGuia_) });
  }
  function vEquipo() {
    return (p_.yo.rol ? '' : '<div class="mt-nota">Administras SIGSO, así que puedes armar este equipo. Los datos de las personas los ve solo quien está en la lista.</div>') +
      U.card({ titulo: 'Quién entra a este control', icono: 'equipo', sinRelleno: true, accion: { texto: 'Dar acceso', clase: 'js-mt-acceso-nuevo' }, cuerpo: tabla(['Persona', 'Rol', 'Qué ve', ''], p_.equipo.map(function (e) {
        var s = e.rol === 'SUPERVISOR';
        return '<tr><td><b>' + U.esc(e.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(e.usuario_email) + '</span></td><td>' + (s ? 'Supervisión' : 'Revisa empresas') + '</td><td>' + (s ? 'Todas las empresas. Asigna, autoriza y cierra' : 'Solo las empresas que tiene asignadas') + '</td><td>' + U.boton({ texto: 'Cambiar', sm: true, variante: 'fantasma', clase: 'js-mt-acceso', datos: { email: e.usuario_email } }) + '</td></tr>';
      }).join(''), 'Agrega primero a quien supervisa.') });
  }

  // --- Ficha del trabajador ---------------------------------------------------------------------------------
  // Lo que corresponde según la planilla y GDE, para no tener que ir a buscarlo a la guía.
  function pistas(p, est, f) {
    var r = [], fq = /^\d{4}/.test(p.fq || ''), sin = /sin ingreso/i.test(p.fq || '');
    if (est === 'NO_ESTA') r.push(sin ? 'La planilla dice «Sin ingreso» y no está en GDE: anótalo así.' : fq ? 'No está y la planilla dice que terminó: ' + GUIA[4][1] : 'No está: si tienes AFP, salud, sueldo y cargo, ingrésala. Si falta alguno, consulta.');
    if (est === 'ACTIVO' && fq) r.push(p.con && p.fq < p.con ? GUIA[6][1] : 'La planilla trae finiquito: ' + GUIA[5][1]);
    if (est === 'ACTIVO' && sin) r.push(GUIA[7][1]);
    if (est === 'FINIQUITADO' && !fq && !sin) r.push('En GDE está finiquitada y en la planilla sigue activa. ' + GUIA[9][1]);
    if (est === 'OTRO_CONTRATO' || est === 'FALTA_CONTRATO') r.push(GUIA[8][1]);
    if (f.plazo && f.plazo.tipo === 'VENCIDO') r.push(GUIA[12][1]);
    if (f.avisos.indexOf('RUT repetido') !== -1) r.push(GUIA[10][1]);
    if (f.avisos.indexOf('RUT no válido') !== -1) r.push('El RUT de la planilla no es válido. Búscala por nombre y pregunta el RUT correcto.');
    if (f.avisos.indexOf('Sueldo bajo el mínimo') !== -1) r.push('El sueldo es menor que el mínimo de ' + plata(p_.cat.sueldo_minimo) + '. Pregunta si tiene jornada parcial.');
    return r.length ? '<b>Qué corresponde</b><ul>' + r.map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' : '';
  }
  function fFila(f) {
    if (!f) return;
    var p = f.planilla, cerrada = emp_.empresa.estado === 'CERRADA';
    var dato = { nombre: f.nombre + ' · ' + p.rut + '-' + p.dv, centro: p.cc, tipo: /^\d{4}/.test(p.fin || '') ? 'Hasta ' + f_(p.fin) : p.fin, fecha: f_(p.con), sueldo: plata(p.su), cargo: p.car, afp: '', cuenta: '' };
    var chk = p_.cat.datos.map(function (d) {
      return '<fieldset class="mt-chk"><legend><b>' + U.esc(d.nombre) + '</b><span class="sx2-tenue">' + (d.id === 'afp' || d.id === 'cuenta' ? U.esc(FIJARSE[d.id]) : 'Planilla: <strong>' + U.esc(dato[d.id] || 'no viene') + '</strong> · ' + U.esc(FIJARSE[d.id])) + '</span></legend><span class="mt-ops">' +
        p_.cat.chk.map(function (c) { return '<label class="mt-op mt-op--' + c.id + '"><input type="radio" name="chk_' + d.id + '" value="' + c.id + '"' + (f.chk[d.id] === c.id ? ' checked' : '') + ' /><span>' + U.esc(c.nombre) + '</span></label>'; }).join('') + '</span></fieldset>';
    }).join('');
    var ges = p_.cat.gestiones.map(function (g) { return '<label class="dp-jef"><input type="checkbox" class="js-mt-ges" value="' + g.id + '"' + (f.gestiones.indexOf(g.id) !== -1 ? ' checked' : '') + ' /><span><b>' + U.esc(g.nombre) + '</b>' + (g.autoriza ? '<span class="sx2-tenue">Pide autorización</span>' : '') + '</span></label>'; }).join('');
    var pl = p_.cat.campos.map(function (c) { var fe = c.id === 'con' || c.id === 'fin' || c.id === 'fq'; return U.campo(c.nombre, entrada('p_' + c.id, fe ? f_(p[c.id]) : p[c.id], 'maxlength="160"' + (fe ? ' placeholder="dd-mm-aaaa"' : ''))); }).join('');
    var caja = '';
    if (f.aut === 'RECHAZADA') caja += '<div class="mt-nota mt-nota--critico"><b>No autorizada:</b> ' + U.esc(f.decision_obs) + '</div>';
    if (f.decision === 'DEVUELTA') caja += '<div class="mt-nota mt-nota--critico"><b>Devuelta:</b> ' + U.esc(f.decision_obs) + '</div>';
    if (f.aut === 'PEDIDA') caja += '<div class="mt-nota mt-nota--alerta"><b>Espera autorización de la supervisión.</b> No hagas el cambio en GDE todavía.</div>';
    if (f.aut === 'AUTORIZADA' && f.estado === 'POR_HACER') caja += '<div class="mt-nota mt-nota--ok"><b>Autorizada por ' + U.esc(quien(f.aut_por)) + '.</b> Ya se puede hacer en GDE.</div>';
    if (sup() && !cerrada) {
      var bt = function (t, a, v) { return U.boton({ texto: t, sm: true, variante: v, clase: 'js-mt-dec', datos: { accion: a, id: f.fila_id, version: f.version } }); };
      caja += '<div class="mt-sup"><b>Supervisión</b>' + '<textarea class="sx2-input js-mt-obs" rows="2" maxlength="1000" placeholder="Observación (obligatoria para devolver, no autorizar o quitar)" aria-label="Observación de la supervisión"></textarea><div class="dp-acciones">' + bt('Quitar fila', 'QUITAR', 'fantasma') +
        (f.aut === 'PEDIDA' ? bt('No autorizar', 'RECHAZAR') + bt('Autorizar', 'AUTORIZAR', 'primario') : f.estado === 'SIN_REVISAR' ? '' : bt('Devolver', 'DEVOLVER') + ((f.estado === 'HECHO' || f.estado === 'CORRECTO') && f.decision !== 'APROBADA' ? bt('Aprobar', 'APROBAR', 'primario') : '')) + '</div></div>';
    }
    var cs = f.consultas.map(function (c) { return num(c.numero) + ' (' + cat('consulta', c.estado).toLowerCase() + ')'; }).join(', ');
    var d = U.formulario({
      titulo: f.nombre, ancho: true,
      subtitulo: '<span class="mt-linea">' + U.badge(cat('estados', f.estado), TONO[f.estado]) + ' <span class="sx2-tenue">' + U.esc([p.rut + '-' + p.dv, p.cc, p.fq && p.fq !== 'Activo' ? 'Finiquito: ' + f_(p.fq) + (p.cau ? ' (' + p.cau + ')' : '') : ''].filter(Boolean).join(' · ')) + '</span></span>',
      campos: caja + '<fieldset class="mt-form"' + (cerrada ? ' disabled' : '') + '>' +
        '<h3>1. Busca en GDE por RUT y por nombre</h3>' + U.campo('Estado en GDE', '<select class="sx2-input js-mt-est" name="est_gde">' + ops(p_.cat.est_gde, f.est_gde, 'Elige…') + '</select>') + '<div class="mt-pista js-mt-pista"></div>' +
        '<div class="js-mt-chk"><h3>2. Compara los 8 datos</h3>' + chk + '</div>' +
        '<h3>3. Anota</h3>' + U.campo('Qué se encontró', area('hallazgo', f.hallazgo, 3, 'Sueldo: GDE dice $529.000; la planilla, $553.553.'), 'El dato de GDE y el de la planilla.') + U.campo('Qué hacer', area('hacer', f.hacer, 2, 'Corregir el sueldo a $553.553.')) +
        '<span class="sx2-campo__et">Gestión en GDE</span><div class="mt-gestiones">' + ges + '</div>' +
        '<div class="sx2-form__fila">' + U.campo('Prioridad', '<select class="sx2-input" name="prioridad">' + ops(p_.cat.prioridades, f.prioridad, 'Sin prioridad') + '</select>') + U.campo('Quién resuelve', '<select class="sx2-input" name="quien">' + ops(['Empresa', 'Practicante', 'Empresa y practicante', 'Supervisor'].map(function (x) { return { id: x, nombre: x }; }), f.quien, '—') + '</select>') + '</div>' +
        U.campo('Estado', '<select class="sx2-input js-mt-estado" name="estado">' + ops(p_.cat.estados.filter(function (x) { return x.id !== 'ESPERANDO' || f.estado === 'ESPERANDO'; }), f.estado) + '</select>', cs ? 'Consultas: ' + cs : 'Si falta un dato, crea la consulta en la pestaña «Consultas».') +
        '<div class="js-mt-hecho"><h3>4. Después de hacerlo en GDE</h3>' + U.campo('Qué se hizo', area('hecho', f.hecho, 2, 'Sueldo corregido. Volví a abrir la ficha y quedó guardado.')) + U.campo('Fecha de la gestión', '<input class="sx2-input" type="date" name="gestion_en" max="' + p_.hoy + '" value="' + U.esc(f.gestion_en) + '" />') + '</div>' +
        '<details class="mt-det"><summary>Corregir un dato de la planilla</summary><p class="sx2-tenue">Solo si la empresa confirmó un cambio. Queda en el historial.</p><div class="mt-tres">' + pl + '</div></details></fieldset>',
      boton: cerrada ? 'Cerrar' : 'Guardar',
      aviso: function (r) { var x = r.data || {}; return x.aut === 'PEDIDA' ? 'Guardado. La supervisión recibió el pedido de autorización.' : x.falta && x.falta.length ? 'Guardado. Falta: ' + x.falta.join(', ') + '.' : 'Guardado.'; },
      preparar: function (v, form) {
        var o = { fila_id: f.fila_id, version: f.version, est_gde: v.est_gde, chk: {}, hallazgo: v.hallazgo, hacer: v.hacer, prioridad: v.prioridad, quien: v.quien, estado: v.estado, hecho: v.hecho, gestion_en: v.gestion_en, planilla: {} };
        p_.cat.datos.forEach(function (x) { if (v['chk_' + x.id]) o.chk[x.id] = v['chk_' + x.id]; });
        o.gestiones = [].slice.call(form.querySelectorAll('.js-mt-ges:checked')).map(function (x) { return x.value; });
        p_.cat.campos.forEach(function (c) { var y = v['p_' + c.id], antes = c.id === 'con' || c.id === 'fin' || c.id === 'fq' ? f_(p[c.id]) : (p[c.id] || ''); if (y !== undefined && y !== String(antes)) o.planilla[c.id] = y; });
        return o;
      },
      enviar: function (o) { return cerrada ? Promise.resolve({ ok: true }) : api('guardarMigTrabFila', o); },
      listo: function () { cargar(); },
      alMontar: function (form) {
        function ajustar() {
          var est = form.querySelector('.js-mt-est').value, no = est === 'NO_ESTA' || est === 'FALTA_CONTRATO', pis = pistas(p, est, f), c = form.querySelector('.js-mt-pista');
          form.querySelector('.js-mt-chk').hidden = no; c.innerHTML = pis; c.hidden = !pis;
          form.querySelector('.js-mt-hecho').hidden = form.querySelector('.js-mt-estado').value !== 'HECHO';
        }
        form.addEventListener('change', ajustar); ajustar();
      }
    });
    return d;
  }

  // --- Otros formularios ----------------------------------------------------------------------------------------
  function fPlanilla() {
    var e = emp_.empresa, visto = null;
    U.formulario({
      titulo: 'Cargar planilla · ' + e.nombre, ancho: true,
      campos: '<p class="mt-nota">En Excel, selecciona desde los títulos (RUT… CAUSAL) hasta la última fila, copia y pega aquí. Lo que ya está cargado no se duplica.</p>' +
        U.campo('Planilla', '<textarea class="sx2-input mt-pegar js-mt-pegar" name="texto" rows="9" placeholder="Pega aquí"></textarea>') + U.campo('¿Cuántas filas trae la planilla en total?', entrada('esperadas', e.total || '', 'inputmode="numeric" maxlength="4"'), 'Cuéntalas en Excel. Si no cuadra, no se carga.') + '<div class="js-mt-previa"></div>',
      boton: 'Revisar', aviso: function (r) { return cuantas(r.data.cargadas, 'fila cargada', 'filas cargadas') + '.'; },
      alMontar: function (form, d) { form.querySelector('.js-mt-pegar').addEventListener('input', function () { visto = null; form.querySelector('.js-mt-previa').innerHTML = ''; d.el.querySelector('.js-sx2-form-ok').textContent = 'Revisar'; }); },
      enviar: function (v, form) {
        v.empresa_id = e.empresa_id; v.confirmar = visto === v.texto;
        return api('cargarMigTrabPlanilla', v).then(function (r) {
          if (!r || !r.ok || !r.data.vista_previa) return r;
          var x = r.data; visto = v.texto;
          form.querySelector('.js-mt-previa').innerHTML = '<div class="mt-nota' + (x.problemas.length ? ' mt-nota--alerta' : ' mt-nota--ok') + '"><b>' + cuantas(x.nuevas, 'fila nueva', 'filas nuevas') + '</b>' + (x.repetidas.length ? ' · ' + x.repetidas.length + ' ya cargadas o repetidas' : '') +
            (x.cabecera ? '' : '<p>No se reconocieron los títulos: se usó el orden habitual, de RUT a CAUSAL. Revisa el ejemplo.</p>') + (x.faltan.length ? '<p>No vienen: ' + U.esc(x.faltan.join(', ')) + '.</p>' : '') +
            (x.problemas.length ? '<ul>' + x.problemas.slice(0, 12).map(function (q) { return '<li>' + U.esc(q.fila + ': ' + q.texto) + '</li>'; }).join('') + (x.problemas.length > 12 ? '<li>y ' + (x.problemas.length - 12) + ' más</li>' : '') + '</ul>' : '') + '</div>' +
            tabla(['RUT', 'Nombre', 'Contrato', 'Sueldo', 'Centro', 'Término', 'Finiquito'], x.muestra.map(function (q) { return '<tr><td>' + U.esc(q.rut + '-' + q.dv) + '</td><td>' + U.esc([q.n, q.a1, q.a2].join(' ')) + '</td><td>' + U.esc(f_(q.con)) + '</td><td>' + U.esc(plata(q.su)) + '</td><td>' + U.esc(q.cc) + '</td><td>' + U.esc(f_(q.fin)) + '</td><td>' + U.esc(f_(q.fq)) + '</td></tr>'; }).join(''));
          return { ok: false, message: x.nuevas ? 'Revisa el ejemplo. Si está bien, presiona «Cargar».' : 'No hay filas nuevas para cargar.', previa: true };
        }).then(function (r) { if (r && r.previa) setTimeout(function () { var b = document.querySelector('.sx2-drawer .js-sx2-form-ok'); if (b) b.textContent = 'Cargar'; }, 0); return r; });
      },
      listo: function () { cargar(); }
    });
  }
  function fRepartir() {
    var visto = '', rev = p_.equipo.filter(function (e) { return e.rol === 'REVISOR'; });
    if (!rev.length) { aviso('Primero agrega en «Equipo» a quienes van a revisar.', 'error'); vista_ = 'equipo'; return pintar(); }
    U.formulario({
      titulo: 'Asignar empresas', ancho: true,
      campos: U.campo('Empresas, una por línea', '<textarea class="sx2-input" name="lista" rows="9" placeholder="Constructora Ejemplo SpA  76.123.456-0"></textarea>', 'El RUT es opcional.') + '<p>' + U.boton({ texto: 'Traer las que faltan de Migración GDE', icono: 'descargar', sm: true, clase: 'js-mt-traer' }) + '</p>' +
        '<span class="sx2-campo__et">¿Quién las revisa?</span><div class="mt-gestiones">' + rev.map(function (e) { return '<label class="dp-jef"><input type="checkbox" class="js-mt-per" value="' + U.esc(e.usuario_email) + '" checked /><span><b>' + U.esc(e.nombre) + '</b></span></label>'; }).join('') + '</div>' +
        '<div class="mt-tres">' + U.campo('Empresas al día, cada persona', entrada('por_dia', 2, 'inputmode="numeric" maxlength="2"')) + U.campo('Días hábiles para terminar', entrada('dias_limite', p_.cat.dias_limite, 'inputmode="numeric" maxlength="2"')) + U.campo('Desde', '<input class="sx2-input" type="date" name="desde" value="' + p_.hoy + '" />') + '</div><div class="js-mt-previa"></div>',
      boton: 'Ver el reparto', aviso: function (r) { return cuantas(r.data.creadas, 'empresa asignada', 'empresas asignadas') + '.'; },
      alMontar: function (form) {
        form.querySelector('.js-mt-traer').addEventListener('click', function () {
          api('getMigTrabPorAsignar').then(function (r) {
            if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo traer.', 'error');
            if (!r.data.clientes.length) return aviso('No falta ninguna de Migración GDE.');
            form.querySelector('[name=lista]').value = r.data.clientes.map(function (c) { return c.nombre + (c.rut ? '  ' + c.rut : ''); }).join('\n');
          });
        });
      },
      preparar: function (v, form) { v.personas = [].slice.call(form.querySelectorAll('.js-mt-per:checked')).map(function (x) { return x.value; }); return v; },
      enviar: function (v, form) {
        var clave = JSON.stringify(v); v.confirmar = clave === visto;
        return api('repartirMigTrab', v).then(function (r) {
          if (!r || !r.ok || !r.data.vista_previa) return r;
          visto = clave; var x = r.data;
          form.querySelector('.js-mt-previa').innerHTML = (x.repetidas.length ? '<div class="mt-nota mt-nota--alerta">Ya estaban o se repiten: ' + U.esc(x.repetidas.join(', ')) + '.</div>' : '') + (x.sin_cliente ? '<div class="mt-nota">' + cuantas(x.sin_cliente, 'empresa no está', 'empresas no están') + ' en Migración GDE: al cerrarlas no se marcarán allá.</div>' : '') +
            tabla(['Empresa', 'Responsable', 'Empieza', 'Límite'], x.plan.map(function (e) { return '<tr><td>' + U.esc(e.nombre) + '</td><td>' + U.esc(quien(e.responsable_email)) + '</td><td>' + f_(e.asignada) + '</td><td>' + f_(e.limite) + '</td></tr>'; }).join(''), 'Ninguna nueva.');
          setTimeout(function () { var b = document.querySelector('.sx2-drawer .js-sx2-form-ok'); if (b) b.textContent = 'Asignar'; }, 0);
          return { ok: false, message: x.plan.length ? 'Revisa el reparto. Si está bien, presiona «Asignar».' : 'No hay empresas nuevas.' };
        });
      },
      listo: function () { vista_ = 'empresas'; cargar(); }
    });
  }
  function fEmpresa() {
    var e = emp_.empresa;
    U.formulario({ titulo: 'Editar ' + e.nombre,
      campos: U.campo('Nombre', entrada('nombre', e.nombre, 'maxlength="160"')) + U.campo('RUT', entrada('rut', e.rut, 'maxlength="14"')) + U.campo('Responsable', '<select class="sx2-input" name="responsable_email">' + personasOps(e.responsable_email) + '</select>') +
        '<div class="sx2-form__fila">' + U.campo('Asignada', '<input class="sx2-input" type="date" name="asignada" value="' + U.esc(e.asignada) + '" />') + U.campo('Fecha límite', '<input class="sx2-input" type="date" name="limite" value="' + U.esc(e.limite) + '" />') + '</div>' + U.campo('Filas que trae la planilla', entrada('filas_planilla', e.filas_planilla, 'inputmode="numeric" maxlength="4"')) + U.campo('Nota', area('nota', e.nota, 3)),
      aviso: 'Guardado.', enviar: function (v) { v.empresa_id = e.empresa_id; return api('guardarMigTrabEmpresa', v); }, listo: function () { cargar(); } });
  }
  function fTexto(o) { U.formulario({ titulo: o.titulo, campos: (o.intro ? '<p class="mt-nota">' + U.esc(o.intro) + '</p>' : '') + U.campo(o.campo, area('t', o.valor, 5, o.ph)), boton: o.boton, aviso: o.aviso, enviar: function (v) { return o.enviar(v.t); }, listo: function () { cargar(); } }); }
  function decidirEmpresa(accion) {
    var id = emp_.empresa.empresa_id;
    if (accion === 'CERRAR') return U.confirmar({ titulo: '¿Cerrar ' + emp_.empresa.nombre + '?', texto: 'Queda solo para consulta y se marca «Trabajadores» en Migración GDE. Se puede reabrir.', boton: 'Cerrar empresa' }).then(function (si) { if (si) hacer('decidirMigTrabEmpresa', { empresa_id: id, accion: accion }, 'Empresa cerrada.'); });
    fTexto({ titulo: accion === 'DEVOLVER' ? 'Devolver la empresa' : 'Reabrir la empresa', campo: accion === 'DEVOLVER' ? '¿Qué hay que corregir?' : '¿Por qué se reabre?', boton: accion === 'DEVOLVER' ? 'Devolver' : 'Reabrir', aviso: 'Listo.', enviar: function (t) { return api('decidirMigTrabEmpresa', { empresa_id: id, accion: accion, observacion: t }); } });
  }
  function fConsulta(c) {
    c = c || { asunto: '', texto: '', prioridad: 'MEDIA', filas: [] };
    U.formulario({ titulo: c.consulta_id ? 'Editar ' + num(c.numero) : 'Nueva consulta', ancho: true,
      campos: U.campo('Asunto', entrada('asunto', c.asunto, 'maxlength="160" placeholder="AFP y salud para ingresar"')) + U.campo('Pregunta para la empresa', '<textarea class="sx2-input" name="texto" rows="5" maxlength="4000">' + U.esc(c.texto) + '</textarea>') + U.campo('Prioridad', '<select class="sx2-input" name="prioridad">' + ops(p_.cat.prioridades, c.prioridad) + '</select>') +
        '<span class="sx2-campo__et">¿Sobre quiénes?</span><div class="mt-elegir">' + emp_.filas.map(function (f) { return '<label><input type="checkbox" class="js-mt-cf" value="' + U.esc(f.fila_id) + '"' + (c.filas.indexOf(f.fila_id) !== -1 ? ' checked' : '') + ' /> ' + U.esc(f.nombre) + ' <span class="sx2-tenue">' + U.esc(cat('estados', f.estado)) + '</span></label>'; }).join('') + '</div>',
      aviso: 'Consulta guardada.', preparar: function (v, form) { v.filas = [].slice.call(form.querySelectorAll('.js-mt-cf:checked')).map(function (x) { return x.value; }); if (c.consulta_id) v.consulta_id = c.consulta_id; else v.empresa_id = emp_.empresa.empresa_id; return v; },
      enviar: function (v) { return api('guardarMigTrabConsulta', v); }, listo: function () { cargar(); } });
  }
  function moverConsulta(id, accion) {
    var c = emp_.consultas.filter(function (x) { return x.consulta_id === id; })[0];
    if (accion === 'COPIAR') {
      var nom = {}; emp_.filas.forEach(function (f) { nom[f.fila_id] = f.nombre; });
      var per = c.filas.map(function (x) { return nom[x]; }).filter(Boolean);
      return navigator.clipboard.writeText(c.texto + (per.length ? '\n\n' + per.map(function (x) { return '- ' + x; }).join('\n') : '')).then(function () { aviso('Texto copiado.'); }, function () { aviso('No se pudo copiar. Selecciónalo a mano.', 'error'); });
    }
    if (accion === 'RESPONDER') return fTexto({ titulo: 'Respuesta a ' + num(c.numero), campo: 'Copia la respuesta tal como llegó', boton: 'Guardar respuesta', aviso: 'Respuesta guardada. Las personas pasaron a «Por hacer».', enviar: function (t) { return api('moverMigTrabConsulta', { consulta_id: id, accion: accion, respuesta: t }); } });
    if (accion === 'ANULAR') return U.confirmar({ titulo: '¿Anular ' + num(c.numero) + '?', texto: 'Queda en el historial.', boton: 'Anular', peligro: true }).then(function (si) { if (si) hacer('moverMigTrabConsulta', { consulta_id: id, accion: accion }, 'Consulta anulada.'); });
    hacer('moverMigTrabConsulta', { consulta_id: id, accion: accion }, { ENVIAR: 'Anotada como enviada.', INSISTIR: 'Anotado.', APLICAR: 'Consulta terminada.' }[accion]);
  }
  function fFuera(x) {
    var n = !x; x = x || { nombre: '', rut: '', centro: '', est_gde: 'Activo', observacion: '', estado: 'POR_INFORMAR', resultado: '' };
    U.formulario({ titulo: n ? 'Persona fuera de planilla' : x.nombre,
      campos: U.campo('Nombre', entrada('nombre', x.nombre, 'maxlength="160"')) + U.campo('RUT', entrada('rut', x.rut, 'maxlength="14"')) + U.campo('Centro de costo en GDE', entrada('centro', x.centro, 'maxlength="160"')) + U.campo('Estado en GDE', entrada('est_gde', x.est_gde, 'maxlength="60"')) + U.campo('Observación', area('observacion', x.observacion, 2)) +
        (n ? '' : U.campo('Estado', '<select class="sx2-input" name="estado">' + ops(p_.cat.fuera, x.estado) + '</select>') + U.campo('En qué quedó', area('resultado', x.resultado, 2)) + '<p><button type="button" class="pf-eliminar js-mt-fuera-quitar" data-id="' + U.esc(x.fuera_id) + '">Quitar de la lista</button></p>'),
      aviso: 'Guardado.', enviar: function (v) { if (n) v.empresa_id = emp_.empresa.empresa_id; else v.fuera_id = x.fuera_id; return api('guardarMigTrabFuera', v); }, listo: function () { cargar(); } });
  }
  function fAcceso(e) {
    var n = !e; e = e || { usuario_email: '', nombre: '', rol: p_.equipo.length ? 'REVISOR' : 'SUPERVISOR' };
    U.formulario({ titulo: n ? 'Dar acceso' : e.nombre,
      campos: U.campo('Correo de su cuenta de SIGSO', entrada('usuario_email', e.usuario_email, 'type="email"' + (n ? '' : ' readonly'))) + U.campo('Nombre', entrada('nombre', e.nombre, 'maxlength="120"')) + U.campo('Rol', '<select class="sx2-input" name="rol">' + ops([{ id: 'REVISOR', nombre: 'Revisa empresas: ve solo las suyas' }, { id: 'SUPERVISOR', nombre: 'Supervisión: ve todo, autoriza y cierra' }], e.rol) + '</select>') +
        (n ? '' : '<p><button type="button" class="pf-eliminar js-mt-acceso-quitar" data-email="' + U.esc(e.usuario_email) + '">Quitar el acceso</button></p>'),
      aviso: 'Guardado.', enviar: function (v) { return api('guardarMigTrabAcceso', v); }, listo: function () { vista_ = 'equipo'; cargar(); } });
  }
  function fImportar() {
    var paquete = null, visto = false;
    U.formulario({ titulo: 'Cargar lo ya revisado', ancho: true,
      campos: '<p class="mt-nota">Sirve para traer una sola vez las empresas que se revisaron antes de usar este control. Nunca reemplaza una empresa que ya está.</p><label class="sx2-campo"><span class="sx2-campo__et">Archivo de carga (.json)</span><input type="file" accept=".json,application/json" class="js-mt-archivo" /></label><div class="js-mt-previa"></div>',
      boton: 'Revisar', aviso: function (r) { var x = r.data; return x.empresas + ' empresas, ' + x.filas + ' trabajadores y ' + x.consultas + ' consultas cargadas.'; },
      alMontar: function (form) { form.querySelector('.js-mt-archivo').addEventListener('change', function (ev) { paquete = null; visto = false; form.querySelector('.js-mt-previa').innerHTML = ''; var a = ev.target.files[0]; if (a) a.text().then(function (t) { paquete = t; }); }); },
      enviar: function (v, form) {
        if (!paquete) return Promise.resolve({ ok: false, message: 'Elige el archivo.' });
        var resp = {}; [].forEach.call(form.querySelectorAll('.js-mt-resp'), function (s) { resp[s.getAttribute('data-n')] = s.value; });
        return api('importarMigTrab', { paquete: paquete, responsables: resp, confirmar: visto }).then(function (r) {
          if (!r || !r.ok || !r.data.vista_previa) return r;
          var x = r.data;
          form.querySelector('.js-mt-previa').innerHTML = tabla(['Empresa', 'Responsable', 'Trabajadores', 'Consultas', 'Fuera de planilla'], x.empresas.map(function (e) { return '<tr><td>' + U.esc(e.nombre) + '</td><td>' + U.esc(e.responsable) + '</td><td>' + e.filas + '</td><td>' + e.consultas + '</td><td>' + e.fuera + '</td></tr>'; }).join('')) +
            x.responsables.map(function (n) { var s = p_.equipo.filter(function (e) { return e.nombre.toLowerCase().indexOf(n.toLowerCase()) === 0; })[0]; return U.campo('«' + n + '» es', '<select class="sx2-input js-mt-resp" data-n="' + U.esc(n) + '">' + ops(p_.equipo.map(function (e) { return { id: e.usuario_email, nombre: e.nombre }; }), s && s.usuario_email, 'Elige…') + '</select>'); }).join('');
          if (x.repetidas.length) return { ok: false, message: 'Ya están cargadas: ' + x.repetidas.join(', ') + '.' };
          visto = true; setTimeout(function () { var b = document.querySelector('.sx2-drawer .js-sx2-form-ok'); if (b) b.textContent = 'Cargar'; }, 0);
          return { ok: false, message: 'Confirma quién es cada responsable y presiona «Cargar».' };
        });
      },
      listo: function () { cargar(); } });
  }
  function exportar(id) {
    api('exportarMigTrab', { empresa_id: id }).then(function (r) {
      if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo descargar.', 'error');
      // Una celda que parte con = + - @ la ejecutaría Excel: se deja como texto.
      var celda = function (x) { x = String(x === null || x === undefined ? '' : x); if (/^[=+\-@\t]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
      var csv = '﻿' + [r.data.cabecera].concat(r.data.filas).map(function (f) { return f.map(celda).join(';'); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = 'control-trabajadores-' + (id ? emp_.empresa.nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' : '') + p_.hoy + '.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      aviso('Respaldo descargado. Tiene datos personales: guárdalo en un lugar privado.');
    });
  }

  // --- Eventos ------------------------------------------------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    var t = ev.target, b;
    if (!raiz_ || !p_ || !t.closest || (!raiz_.contains(t) && !t.closest('.sx2-drawer'))) return;
    function es(c) { b = t.closest('.' + c); return b; }
    function at(n) { return b.getAttribute('data-' + n) || ''; }
    if (es('js-mt-vista')) { vista_ = at('id'); return pintar(); }
    if (es('js-mt-tab')) { tab_ = at('id'); return pintar(); }
    if (es('js-mt-volver')) { emp_ = null; vista_ = 'empresas'; pintar(); return cargar(); }
    if (es('js-mt-ir')) return abrirEmpresa(at('emp'), at('tab'), at('fila'));
    if (es('js-mt-empresa')) return abrirEmpresa(at('id'));
    if (es('js-mt-fila')) return fFila(filaDe(at('id')));
    if (es('js-mt-femp')) { filtroEmp_ = at('id'); return pintar(); }
    if (es('js-mt-ffila')) { filtro_ = at('id'); return pintar(); }
    if (raiz_.contains(t) && es('sx2-kpi--clic')) { ev.stopImmediatePropagation(); filtroEmp_ = at('filtro').slice(4); vista_ = 'empresas'; return pintar(); }
    if (es('js-mt-repartir')) return fRepartir();
    if (es('js-mt-importar')) return fImportar();
    if (es('js-mt-exportar')) return exportar(at('id'));
    if (es('js-mt-planilla')) return fPlanilla();
    if (es('js-mt-emp-editar')) return fEmpresa();
    if (es('js-mt-emp-dec')) return decidirEmpresa(at('accion'));
    if (es('js-mt-corregida')) return hacer('avisarMigTrabCorregida', { empresa_id: emp_.empresa.empresa_id }, 'La supervisión puede volver a revisarla.');
    if (es('js-mt-cons-nueva')) return fConsulta(null);
    if (es('js-mt-cons-editar')) return fConsulta(emp_.consultas.filter(function (x) { return x.consulta_id === at('id'); })[0]);
    if (es('js-mt-cons')) return moverConsulta(at('id'), at('accion'));
    if (es('js-mt-listado')) return hacer('guardarMigTrabEmpresa', { empresa_id: emp_.empresa.empresa_id, listado: at('v') }, 'Guardado.');
    if (es('js-mt-fuera-nueva')) return fFuera(null);
    if (es('js-mt-fuera-quitar')) { cerrarDrawer(); return hacer('guardarMigTrabFuera', { fuera_id: at('id'), borrar: true }, 'Quitada de la lista.'); }
    if (es('js-mt-fuera')) return fFuera(emp_.fuera.filter(function (x) { return x.fuera_id === at('id'); })[0]);
    if (es('js-mt-dia')) { var hoy = p_.dias.filter(function (d) { return d.fecha === p_.hoy && d.usuario_email === p_.yo.email; })[0]; return fTexto({ titulo: 'Cierre del día', campo: '¿Qué trabas hubo y qué queda para mañana?', valor: hoy ? hoy.nota : '', boton: 'Guardar', aviso: 'Guardado.', enviar: function (x) { return api('guardarMigTrabDia', { texto: x }); } }); }
    if (es('js-mt-acceso-nuevo')) return fAcceso(null);
    if (es('js-mt-acceso-quitar')) { var em = at('email'); return api('guardarMigTrabAcceso', { usuario_email: em, activo: false }).then(function (r) { if (r && r.ok) { cerrarDrawer(); aviso('Acceso quitado.'); cargar(); } else aviso((r && r.message) || 'No se pudo.', 'error'); }); }
    if (es('js-mt-acceso')) return fAcceso(p_.equipo.filter(function (x) { return x.usuario_email === at('email'); })[0]);
    if (es('js-mt-dec')) {
      var btn = b, o = b.closest('.mt-sup').querySelector('.js-mt-obs'), ac = at('accion');
      if (!o.value.trim() && ['RECHAZAR', 'DEVOLVER', 'QUITAR'].indexOf(ac) !== -1) { o.focus(); return aviso('Escribe la observación.', 'error'); }
      btn.disabled = true;
      return api('decidirMigTrabFila', { fila_id: at('id'), version: at('version'), accion: ac, observacion: o.value }).then(function (r) {
        btn.disabled = false; if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo.', 'error');
        cerrarDrawer(); aviso({ AUTORIZAR: 'Autorizada.', RECHAZAR: 'No autorizada: verá tu motivo.', APROBAR: 'Aprobada.', DEVOLVER: 'Devuelta con tu observación.', QUITAR: 'Fila quitada.' }[ac]); cargar();
      });
    }
  }, true);
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && raiz_ && ev.target.matches && raiz_.contains(ev.target) && ev.target.matches('tr.mt-clic')) { ev.preventDefault(); ev.target.click(); }
  });
  document.addEventListener('input', function (ev) {
    var i = ev.target;
    if (!raiz_ || !i.classList || !i.classList.contains('js-mt-buscar')) return;
    var k = i.getAttribute('data-k');
    if (k === 'emp') buscaEmp_ = i.value; else if (k === 'fila') busca_ = i.value; else buscaGuia_ = i.value;
    clearTimeout(tb_);
    tb_ = setTimeout(function () { var pos = i.selectionStart; pintar(); var n = raiz_.querySelector('.js-mt-buscar[data-k=' + k + ']'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200);
  });

  // Entrada propia en el menú: la misma pantalla, sin pasar por el departamento.
  function abrir() {
    var c = document.getElementById('modulo-control_trabajadores');
    if (!c) return;
    if (!c.querySelector('.mt')) c.innerHTML = '<div class="sx2 dp"><div class="sx2-pagina"><div class="mt"></div></div></div>';
    montar(c.querySelector('.mt'), { entra: true });
  }
  function refrescar() { if (raiz_ && p_ && !document.querySelector('.sx2-drawer') && !raiz_.contains(document.activeElement)) cargar(); }
  window.SigsoMigTrab = { montar: montar, abrir: abrir, refrescar: refrescar };
})();
