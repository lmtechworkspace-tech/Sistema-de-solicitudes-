/**
 * migracion-trabajadores-v2.js — Dotación GDE, antes «Control de trabajadores» (21-12-2026).
 *
 * Vive dentro del Dpto. de Plataformas (depto-plataformas-v2.js llama a SigsoMigTrab.montar).
 *   Hoy (la cola de tareas y una tarea a la vez) · Empresas (ficha: Trabajadores, Consultas, Fuera de
 *   planilla, Historial) · Día a día · Ayuda · Equipo. Supervisión ve todo; quien revisa, solo sus empresas; el resto del
 *   departamento, el avance sin personas. Los permisos los decide backend/logica/migracionTrabajadores.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var raiz_ = null, ctx_ = {}, p_ = null, emp_ = null, vista_ = 'panel', foco_ = null, luego_ = [], fase_ = '', verComo_ = '', verTodo_ = false, borrador_ = {}, tab_ = 'check', filtro_ = '', busca_ = '', filtroEmp_ = '', buscaEmp_ = '', buscaGuia_ = '', turno_ = 0, tb_ = null;
  var TONO = { SIN_REVISAR: 'neutro', POR_HACER: 'primario', POR_CONSULTAR: 'duda', ESPERANDO: 'alerta', HECHO: 'ok', CORRECTO: 'ok' };
  var TONO_E = { SIN_PLANILLA: 'neutro', SIN_EMPEZAR: 'neutro', EN_CURSO: 'primario', ESPERANDO: 'alerta', EN_REVISION: 'primario', POR_CERRAR: 'primario', CERRADA: 'ok' };
  var TONO_C = { POR_ENVIAR: 'duda', ENVIADA: 'alerta', RESPONDIDA: 'primario', APLICADA: 'ok', ANULADA: 'neutro' };
  var TONO_P = { URGENTE: 'critico', ALTA: 'alerta', MEDIA: 'neutro', BAJA: 'neutro' };

  // Las reglas del manual y las que se agregaron para lo que el manual no resuelve.
  var GUIA = [
    ['No está en GDE y tengo sus datos', 'Ingresarla. En el paso 5, «Modo de Firma» va en «Solo asignar en sistema (Personal activo)».', 1],
    ['Faltan datos personales', 'Usar el relleno: nacimiento 09-09-1999, nacionalidad Chilena, estado civil Soltero, dirección PENDIENTE, email pendiente@gmail.com, teléfono 9999999.', 1],
    ['Falta la cuenta bancaria', 'Banco Estado, Cuenta Vista, RUT sin dígito verificador.', 1],
    ['Falta AFP o salud', 'Ingresarla con AFP Uno y Fonasa, y marcarlo como provisorio. SIGSO le pide el dato real a la empresa y la fila no queda lista hasta cambiarlo.', 0],
    ['El cargo no aparece en GDE', 'Usar el más parecido y marcarlo como provisorio, con el nombre que pusiste.', 0],
    ['Falta el sueldo, o la planilla no trae el cargo', 'No ingresar. Usar «Tengo una duda» para preguntarlo.', 0],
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
    if (p_) { pintar(); if (foco_) return; } else el.innerHTML = cab() + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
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
      emp_ = r.data; vista_ = 'empresas'; tab_ = tab || 'check'; filtro_ = ''; busca_ = '';
      pintar(); window.scrollTo(0, 0);
      if (fila) fFila(filaDe(fila));
    });
  }
  function filaDe(id) { return emp_.filas.filter(function (f) { return f.fila_id === id; })[0]; }
  function hacer(accion, d, msg) { return api(accion, d).then(function (r) { if (r && r.ok) { if (msg) aviso(msg); return cargar().then(function () { return r; }); } aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; }); }
  /** Al guardar un formulario abierto desde una tarea: si quedó resuelta sigue la próxima; si no, se vuelve a ella. */
  function trasForm() {
    if (!foco_) return cargar();
    var id = foco_.t.id; emp_ = null; foco_ = null;
    return cargar().then(function () { var x = tareaDe(id) || pendientes()[0]; if (x) abrirFoco(x); });
  }
  function cerrarDrawer() { var x = document.querySelector('.sx2-drawer .js-sx2-drawer-cerrar'); if (x) x.click(); }

  // --- Marco -------------------------------------------------------------------------------------
  function cab(titulo, sub, acc) {
    return '<header class="sx2-cabecera dp-cab"><div class="sx2-cabecera__txt"><h1>' + U.esc(titulo || 'Dotación GDE') + '</h1><span class="dp-sub">' + U.esc(sub || 'Cada persona de la planilla, comparada con su ficha de GDE.') + '</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acc || '') + '</div></header>';
  }
  function pintar() {
    if (!raiz_) return;
    var h;
    if (!p_.yo.rol) h = cab() + vEquipo();
    else if (foco_) h = vFoco();
    else if (emp_) h = vEmpresa();
    else if (lote_ && sup()) h = vLoteForm();
    else {
      var acc = !sup() ? '' : vista_ === 'empresas' ? U.boton({ texto: 'Cargar revisión previa', icono: 'subir', clase: 'js-mt-importar' }) + U.boton({ texto: 'Asignar sin correo', icono: 'nueva', clase: 'js-mt-repartir' })
        : vista_ === 'recepcion' || !p_.total.empresas ? U.boton({ texto: 'Registrar un correo', icono: 'correo', variante: 'primario', clase: 'js-mt-lote-nuevo' }) : '';
      var np = (p_.preguntas || []).reduce(function (n, x) { return n + x.por_enviar; }, 0);
      var vs = [{ id: 'panel', texto: 'Hoy' }].concat(sup() ? [{ id: 'recepcion', texto: 'Recepción' }, { id: 'preguntas', texto: 'Preguntas' + (np ? ' (' + np + ')' : '') }] : [], [{ id: 'empresas', texto: sup() ? 'Empresas' : 'Mis empresas' }, { id: 'dias', texto: 'Día a día' }, { id: 'guia', texto: 'Ayuda' }], p_.yo.da_acceso ? [{ id: 'equipo', texto: 'Equipo' }] : []);
      h = cab(vista_ === 'panel' && !sup() ? 'Hola, ' + String(p_.yo.nombre).split(' ')[0] : '', vista_ === 'panel' ? (sup() ? 'Lo que espera tu decisión y cómo avanza el equipo.' : 'Sigue la lista en orden. SIGSO te muestra siempre lo que toca.') : '', acc) + '<div class="mt-nav">' + U.segmento(vs, vista_, 'js-mt-vista') + '</div>' +
        (vista_ === 'empresas' ? vEmpresas() : vista_ === 'recepcion' && sup() ? vRecepcion() : vista_ === 'preguntas' && sup() ? vPreguntas() : vista_ === 'dias' ? vDias() : vista_ === 'guia' ? vGuia() : vista_ === 'equipo' ? vEquipo() : vHoy());
    }
    // La misma pantalla vuelta a dibujar no repite la animación de entrada.
    var pv = [vista_, emp_ && emp_.empresa.empresa_id, foco_ && foco_.t.id, !!lote_].join('|'); raiz_.classList.toggle('mt--quieto', pv === dibujada_); dibujada_ = pv;
    raiz_.innerHTML = h;
    U.animar(raiz_);
  }

  // --- Quien no está en el control: solo el avance ------------------------------------------------
  function vAvance() {
    var a = ctx_.avance || { empresas: [], total: 0, cerradas: 0 };
    var N = { SIN_PLANILLA: 'Falta la planilla', SIN_EMPEZAR: 'Sin empezar', EN_CURSO: 'En curso', ESPERANDO: 'Esperando respuesta', EN_REVISION: 'Lista para revisar', POR_CERRAR: 'Lista para cerrar', CERRADA: 'Cerrada' };
    return cab('Dotación GDE', 'Avance por empresa. Los datos de las personas los ve solo el equipo de este control.') +
      U.card({ sinRelleno: true, titulo: a.cerradas + ' de ' + a.total + ' empresas cerradas', icono: 'empresa', cuerpo: tabla(['Empresa', 'Avance', 'Estado'], a.empresas.map(function (e) {
        return '<tr><td><b>' + U.esc(e.nombre) + '</b></td><td class="mt-avance">' + U.barra(e.pct) + '<span>' + e.listas + ' de ' + e.total + '</span></td><td>' + U.badge(N[e.estado], TONO_E[e.estado]) + '</td></tr>';
      }).join(''), 'Todavía no hay empresas asignadas.') });
  }

  // --- El flujo (22-12-2026) ------------------------------------------------------------------------------------
  // Preguntar → esperar → decidir → hacer en GDE → cerrar. El servidor arma la cola (tareas_); aquí se muestra de a una.
  var GDE = 'https://clientes.gd-e.cl/';
  var T_ = {
    CORREO: ['correo', 'Pregunta por enviar', ''],
    PEDIR_FALTA: ['correo', 'Pedir lo que falta', 'Pídelo todo de una vez, antes de empezar.'],
    INSISTIR_FALTA: ['campana', 'Insistir por lo que falta', 'Pasaron 2 días hábiles y sigue faltando.'],
    ASIGNAR: ['equipo', 'Asignar', 'Nadie puede empezar hasta que las repartas.'],
    PREGUNTAR: ['correo', 'Escribir a Administración', 'La respuesta puede tardar días: mientras antes salga, mejor.'],
    INSISTIR: ['campana', 'Insistir', 'Pasaron 2 días hábiles sin respuesta.'],
    LISTADO: ['lista', 'Revisar el listado de GDE', 'Una persona activa que no está en la planilla se le informa a Administración.'],
    CRUZAR: ['tabla', 'Cruzar con GDE', 'SIGSO compara el listado de GDE con la planilla y te deja solo las diferencias.'],
    COMPROBAR: ['escudo', 'Comprobar con otro cruce', 'Confirma que los cambios quedaron guardados en GDE.'],
    PLANILLA: ['subir', 'Cargar la planilla', 'Sin la planilla no hay con qué comparar.'],
    HACER: ['editar', 'Hacer en GDE', 'Ya está claro qué hay que hacer.'],
    DECIDIR: ['bombilla', 'Decidir qué hacer', 'Ya tienes la información: falta decidir qué corresponde.'],
    APLICAR: ['check', 'Aplicar la respuesta', 'Administración contestó.'],
    COMPARAR: ['ojo', 'Comparar con GDE', 'Todavía nadie revisa a estas personas.'],
    COMPLETAR: ['portapapeles', 'Completar el registro', 'Falta un dato para darla por lista.'],
    DEVUELTA: ['alerta', 'Corregir', 'La supervisión la devolvió.'],
    EMPRESA_DEVUELTA: ['alerta', 'Corregir', 'La supervisión devolvió la empresa.'],
    RECHAZADA: ['alerta', 'No se autorizó', 'La supervisión no autorizó lo que pediste: lee el motivo y decide otra cosa.'],
    RESPUESTA: ['reloj', 'Esperando a Administración', ''],
    AUTORIZACION: ['candado', 'Espera autorización', ''],
    SUPERVISION: ['comentario', 'Pregunta a la supervisión', ''],
    CIERRE: ['escudo', 'La supervisión la está revisando', ''],
    AUTORIZAR: ['candado', 'Autorizar', 'Sin tu permiso no se puede hacer en GDE.'],
    RESPONDER: ['comentario', 'Responder una duda', 'Alguien del equipo está detenido en esto.'],
    REVISAR: ['ojo', 'Revisar una muestra', 'La empresa está lista: mira algunas fichas antes de cerrarla.'],
    CERRAR: ['escudo', 'Cerrar la empresa', 'Está todo aprobado.']
  };
  function per_() { return verComo_ || (sup() ? '' : p_.yo.email); }
  function mias(l) { var p = per_(); return (p_.tareas[l] || []).filter(function (t) { return !p || t.responsable_email === p; }); }
  function pendientes() { return sup() && !verComo_ ? p_.tareas.sup : mias('ahora'); }
  function tituloT(t) {
    if (t.tipo === 'PEDIR_FALTA' || t.tipo === 'INSISTIR_FALTA') return (t.tipo === 'PEDIR_FALTA' ? 'Pide lo que falta de ' : 'Insiste por lo que falta de ') + cuantas(t.n, 'empresa', 'empresas');
    if (t.tipo === 'ASIGNAR') return 'Asigna ' + cuantas(t.n, 'empresa', 'empresas');
    if (t.tipo === 'PREGUNTAR') return 'Envía ' + cuantas(t.n, 'pregunta', 'preguntas') + ' de ' + cuantas(t.empresas, 'empresa', 'empresas');
    if (t.tipo === 'INSISTIR') return 'Insiste por ' + cuantas(t.n, 'pregunta', 'preguntas') + ' sin respuesta';
    if (t.tipo === 'COMPARAR' && t.cruzada) return 'Revisa ' + cuantas(t.n, 'diferencia', 'diferencias') + ' de ' + t.empresa;
    if (t.tipo === 'COMPROBAR') return 'Comprueba ' + cuantas(t.n, 'cambio', 'cambios') + ' de ' + t.empresa;
    if (t.tipo === 'CRUZAR') return 'Cruza a ' + t.empresa + ' con GDE';
    if (t.tipo === 'COMPARAR') return 'Compara a ' + cuantas(t.n, 'trabajador', 'trabajadores') + ' de ' + t.empresa;
    if (t.tipo === 'REVISAR') return 'Revisa ' + cuantas(t.n, 'ficha', 'fichas') + ' de ' + t.empresa;
    return t.titulo;
  }
  function subT(t) { return [t.empresa && tituloT(t).indexOf(t.empresa) === -1 ? t.empresa : '', t.detalle].filter(Boolean).join(' · ') || T_[t.tipo][2]; }
  function filaT(t, i) {
    var x = T_[t.tipo];
    return '<li><button type="button" class="mt-tarea js-mt-foco' + (t.urgente ? ' mt-tarea--urgente' : '') + '" data-id="' + U.esc(t.id) + '"><span class="mt-tarea__n">' + (i + 1) + '</span><span class="mt-tarea__ico">' + U.ico(x[0], 18) + '</span><span class="mt-tarea__t"><b>' + U.esc(tituloT(t)) + '</b><span>' + U.esc(x[1] + ' · ' + subT(t)) + '</span></span>' +
      (t.urgente ? U.badge('Urgente', 'critico', true) : '') + (t.autorizada ? U.badge('Autorizada', 'ok', true) : '') + U.ico('derecha', 16) + '</button></li>';
  }
  function comoFunciona(cierre) {
    var P = [['correo', 'Pregunta', 'Escribe aquí lo que falta saber. La supervisión lo manda a Administración en un solo correo.'], ['reloj', 'Espera', 'Mientras contestan, sigues con otra tarea. La respuesta aparece sola en tu lista.'], ['editar', 'Haz en GDE', 'Con la respuesta, sigues los pasos en pantalla. Lo delicado pide permiso antes.'], ['escudo', 'Cierra', 'Con todos listos, la supervisión revisa una muestra y cierra la empresa.']];
    return '<section class="mt-como"><h2>Así avanza cada empresa</h2><ol>' + P.map(function (x, i) { return '<li><span class="mt-como__ico">' + U.ico(x[0], 20) + '</span><b>' + (i + 1) + '. ' + x[1] + '</b><p>' + x[2] + '</p></li>'; }).join('') + '</ol>' +
      (cierre ? '<p class="mt-como__pie">No tienes que decidir el orden: SIGSO te muestra siempre la tarea que sigue. Si te trabas, usa «Necesito ayuda».</p>' + U.boton({ texto: 'Entendido, empezar', variante: 'primario', icono: 'derecha', clase: 'js-mt-entendido' }) : '') + '</section>';
  }
  function llaveVisto() { return 'sigso_mt_flujo_' + p_.yo.email; }
  function visto() { try { return localStorage.getItem(llaveVisto()) === '1'; } catch (e) { return true; } }

  function vHoy() {
    var t = p_.total, s = sup() && !verComo_;
    if (!t.empresas) return U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: s ? 'Todavía no hay empresas' : 'No tienes empresas asignadas', texto: s ? 'Cuando llegue el correo de Administración, regístralo con sus Excel.' : 'Cuando te asignen una, aparece aquí.' }) });
    var todas = pendientes(), esp = s ? [] : mias('espera'), h = '';
    if (verComo_) h += '<div class="mt-nota mt-vercomo"><span>Estás viendo el día de <b>' + U.esc(quien(verComo_)) + '</b>.</span>' + U.boton({ texto: 'Volver al mío', sm: true, clase: 'js-mt-vercomo', datos: { email: '' } }) + '</div>';
    if (!s && !verComo_ && !visto()) return comoFunciona(true);
    if (!s) h += vRuta(todas, esp);
    var ver = fase_ && !s ? (fase_ !== 'gde' ? [] : todas.filter(function (x) { return x.fase === fase_; })) : todas;
    if (!fase_ || fase_ === 'gde' || s) h += ver.length ? vSigue(ver[0], ver.length) : '<section class="mt-sigue mt-sigue--libre"><span class="mt-sigue__ico">' + U.ico('check', 26) + '</span><div><h2>' + (s ? 'Nada espera tu decisión' : fase_ ? 'Nada pendiente en este paso' : 'No te queda nada por hacer ahora') + '</h2><p>' + (s ? 'Abajo está el avance de cada persona.' : esp.length ? 'Lo que falta depende de una respuesta. Cuando llegue, aparece aquí.' : 'Avísale a la supervisión para que te asigne más empresas.') + '</p></div></section>';
    var resto = ver.slice(1), max = verTodo_ ? 999 : 6;
    if (resto.length) h += U.card({ i: 2, titulo: 'Después sigue', icono: 'lista', sub: String(resto.length), sinRelleno: true, cuerpo: '<ol class="mt-cola">' + resto.slice(0, max).map(function (x, i) { return filaT(x, i + 1); }).join('') + '</ol>' + (resto.length > max ? '<p class="mt-mas">' + U.boton({ texto: 'Ver las ' + resto.length, sm: true, variante: 'fantasma', clase: 'js-mt-vertodo' }) + '</p>' : '') });
    if (s) return h + vPersonas() + vVence();
    if (fase_ !== 'gde') h += vEspera(esp.filter(function (x) { return !fase_ || (x.tipo === 'CORREO') === (fase_ === 'preguntar'); }));
    return h + vHoyHecho() + vVence();
  }
  function vRuta(todas, esp) {
    var a = p_.avance.filter(function (x) { return x.usuario_email === per_(); })[0] || { filas: 0, listas: 0 };
    var n = function (f) { return todas.filter(function (x) { return x.fase === f; }).reduce(function (s, x) { return s + (x.tipo === 'COMPARAR' ? x.n : 1); }, 0); };
    var co = esp.filter(function (x) { return x.tipo === 'CORREO'; }), es = esp.length - co.length, pr = co.reduce(function (s, x) { return s + x.n + (x.fuera ? 1 : 0); }, 0);
    var P = [['preguntar', 'correo', 'Preguntar', pr, pr === 1 ? 'pregunta por enviar' : 'preguntas por enviar'], ['espera', 'reloj', 'Esperar', es, es === 1 ? 'asunto en espera' : 'asuntos en espera'], ['gde', 'editar', 'Hacer en GDE', n('gde'), n('gde') === 1 ? 'tarea lista para hacer' : 'tareas listas para hacer'], ['', 'check', 'Trabajadores listos', a.listas, 'de ' + a.filas]];
    return '<div class="mt-ruta">' + P.map(function (x, i) {
      return '<button type="button" class="mt-ruta__p js-mt-fase' + (fase_ && fase_ === x[0] ? ' es-activa' : '') + (i === 3 ? ' mt-ruta__p--fin' : '') + '" data-id="' + (fase_ === x[0] ? '' : x[0]) + '" aria-pressed="' + (!!fase_ && fase_ === x[0]) + '"><span class="mt-ruta__ico">' + U.ico(x[1], 18) + '</span><span class="mt-ruta__t">' + x[2] + '</span><span class="mt-ruta__c"><b>' + x[3] + '</b> ' + x[4] + '</span>' + (i === 3 ? U.barra(a.filas ? a.listas * 100 / a.filas : 0, 'ok') : '') + '</button>';
    }).join('') + '</div>';
  }
  function vSigue(t, n) {
    var x = T_[t.tipo];
    return '<section class="mt-sigue' + (t.urgente ? ' mt-sigue--urgente' : '') + '"><span class="mt-sigue__ico">' + U.ico(x[0], 26) + '</span><div class="mt-sigue__t"><span class="mt-sigue__et">' + (t.urgente ? 'Urgente: empieza por aquí' : 'Lo que sigue') + '</span><h2>' + U.esc(tituloT(t)) + '</h2><p>' + U.esc([x[1], subT(t)].join(' · ')) + '</p>' + (x[2] && subT(t) !== x[2] ? '<p class="mt-sigue__por">' + U.esc(x[2]) + '</p>' : '') + '</div>' +
      U.boton({ texto: 'Empezar', variante: 'primario', icono: 'derecha', clase: 'js-mt-foco mt-grande', datos: { id: t.id } }) + '</section>';
  }
  function vEspera(esp) {
    if (!esp.length) return fase_ ? U.card({ cuerpo: U.vacio({ icono: 'reloj', titulo: 'No estás esperando nada', texto: 'Cuando escribas una pregunta o pidas permiso, aparece aquí.' }) }) : '';
    return U.card({ i: 3, titulo: 'En espera', icono: 'reloj', sub: String(esp.length), sinRelleno: true, cuerpo: '<ul class="mt-lista">' + esp.map(function (t) {
      var x = T_[t.tipo], r = t.tipo === 'RESPUESTA', c = t.tipo === 'CORREO';
      return '<li class="mt-esp"><span class="mt-tarea__ico">' + U.ico(x[0], 18) + '</span><span class="mt-tarea__t"><b>' + U.esc(r || c ? t.empresa : t.titulo) + '</b><span>' + U.esc(r || c ? [t.n ? cuantas(t.n, 'pregunta', 'preguntas') + (c ? ' por enviar' : t.n === 1 ? ' enviada' : ' enviadas') : '', t.fuera ? cuantas(t.fuera, 'persona', 'personas') + ' fuera de la planilla' : '', c ? 'la supervisión las manda a Administración' : t.n ? (t.dias ? cuantas(t.dias, 'día hábil', 'días hábiles') + ' sin respuesta' : 'enviado hoy') : ''].filter(Boolean).join(' · ') : [x[1], t.titulo === t.empresa ? '' : t.empresa, t.detalle].filter(Boolean).join(' · ')) + '</span></span></li>';
    }).join('') + '</ul>' });
  }
  function vHoyHecho() {
    var d = p_.dias.filter(function (x) { return x.fecha === p_.hoy && x.usuario_email === per_(); })[0] || { revisadas: 0, gestiones: 0, consultas: 0, nota: '' };
    return U.card({ i: 4, titulo: 'Tu día', icono: 'calendario', cuerpo: '<div class="mt-dia"><span><b>' + d.consultas + '</b> preguntas escritas</span><span><b>' + d.gestiones + '</b> gestiones en GDE</span><span><b>' + d.revisadas + '</b> trabajadores revisados</span>' +
      (verComo_ ? '' : U.boton({ texto: d.nota ? 'Editar el cierre del día' : 'Cerrar el día', icono: 'documento', sm: true, clase: 'js-mt-dia' })) + '</div>' + (d.nota ? '<div class="mt-nota"><b>Tu nota de hoy:</b> ' + U.esc(d.nota) + '</div>' : '<p class="sx2-tenue mt-dia__p">Antes de irte, anota en dos líneas qué te trabó y qué queda para mañana.</p>') });
  }
  function vPersonas() {
    return '<h2 class="mt-tit">Cómo va cada persona</h2><div class="mt-dos">' + p_.avance.filter(function (a) { return a.empresas; }).map(function (a) {
      var mio = function (l) { return p_.tareas[l].filter(function (t) { return t.responsable_email === a.usuario_email; }); }, ah = mio('ahora'), es = mio('espera'), hoy = p_.dias.filter(function (d) { return d.fecha === p_.hoy && d.usuario_email === a.usuario_email; })[0];
      return U.card({ titulo: a.nombre, icono: 'persona', sub: cuantas(a.empresas, 'empresa', 'empresas'), cuerpo: '<div class="mt-per">' + U.barra(a.filas ? a.listas * 100 / a.filas : 0, 'ok') + '<p><b>' + a.listas + ' de ' + a.filas + '</b> trabajadores listos</p><p class="mt-per__s">' + (ah[0] ? '<span class="sx2-tenue">Le toca ahora</span><b>' + U.esc(tituloT(ah[0])) + '</b>' : '<span class="sx2-tenue">No tiene tareas: ' + (es.length ? 'espera respuestas o tu revisión.' : 'puedes asignarle más empresas.') + '</span>') + '</p>' +
        '<p class="mt-linea">' + U.badge(cuantas(ah.length, 'tarea', 'tareas'), ah.length ? 'primario' : 'neutro', true) + U.badge(es.length + ' en espera', 'alerta', true) + (hoy && (hoy.consultas || hoy.gestiones || hoy.revisadas) ? U.badge('Avanzó hoy', 'ok', true) : U.badge('Sin movimientos hoy', 'neutro', true)) + '</p>' + (hoy && hoy.nota ? '<div class="mt-nota">' + U.esc(hoy.nota) + '</div>' : '') +
        U.boton({ texto: 'Ver su día', sm: true, icono: 'ojo', clase: 'js-mt-vercomo', datos: { email: a.usuario_email } }) + '</div>' });
    }).join('') + '</div>';
  }
  function vVence() {
    var p = per_(), mis = {}; p_.empresas.forEach(function (e) { mis[e.empresa_id] = !p || e.responsable_email === p; });
    var l = p_.vencimientos.filter(function (v) { return mis[v.empresa_id]; });
    if (!l.length) return '';
    return '<details class="mt-plazos"><summary>' + U.ico('reloj', 16) + ' <b>' + cuantas(l.length, 'contrato vencido o por vencer', 'contratos vencidos o por vencer') + '</b></summary><ul class="mt-lista">' + l.map(function (v) { return item(U.badge(plazoTxt(v.faltan), v.faltan < 0 ? 'critico' : 'alerta'), v.nombre, v.empresa + ' · ' + f_(v.fin) + ' · ' + cat('estados', v.estado), { emp: v.empresa_id, fila: v.fila_id }); }).join('') + '</ul></details>';
  }

  // --- Una tarea a la vez ---------------------------------------------------------------------------------------
  function tareaDe(id) { return [].concat(p_.tareas.ahora, p_.tareas.espera, p_.tareas.sup).filter(function (t) { return t.id === id; })[0]; }
  function abrirFoco(t) {
    if (!t) return;
    if (t.ir) {
      foco_ = null; emp_ = null; lote_ = null; vista_ = t.ir === 'preguntas' ? 'preguntas' : 'recepcion'; if (vista_ === 'preguntas') z_.tab = t.tipo === 'INSISTIR' ? 'espera' : 'enviar'; if (t.lote_id) z_['ver_' + t.lote_id] = '1';
      pintar(); window.scrollTo(0, 0); var a = t.lote_id && raiz_.querySelector('[data-lote="' + t.lote_id + '"]'); if (a) a.scrollIntoView({ block: 'start' }); return;
    }
    if (t.tipo === 'EMPRESA_DEVUELTA' || t.tipo === 'CERRAR') return abrirEmpresa(t.empresa_id);
    api('getMigTrabEmpresa', { empresa_id: t.empresa_id }).then(function (r) {
      if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo abrir.', 'error');
      emp_ = null; foco_ = { t: t, d: r.data, f: r.data.filas.filter(function (x) { return x.fila_id === t.fila_id; })[0] };
      if (t.tipo === 'REVISAR') foco_.f = r.data.filas.filter(function (x) { return !x.decision; }).sort(function (x, y) { return (y.estado === 'HECHO') - (x.estado === 'HECHO'); })[0];
      pintar(); window.scrollTo(0, 0);
      var h = raiz_.querySelector('.mt-foco h1'); if (h) h.focus();
    });
  }
  function siguiente(msg, primero) {
    var antes = foco_ && foco_.t.id; foco_ = null; aviso(msg);
    return cargar().then(function () {
      var l = pendientes().filter(function (t) { return t.id !== antes && luego_.indexOf(t.id) === -1; });
      if (fase_) l = l.filter(function (t) { return t.fase === fase_; });
      var t = primero && tareaDe(primero) || l[0];
      if (t) abrirFoco(t); else window.scrollTo(0, 0);
    });
  }
  function cop(v, et) { return v ? '<button type="button" class="mt-cop js-mt-copiar" data-v="' + U.esc(v) + '" title="Copiar">' + (et ? '<span>' + U.esc(et) + '</span>' : '') + '<b>' + U.esc(v) + '</b>' + U.ico('copiar', 14) + '</button>' : (et ? '<span class="mt-cop mt-cop--no"><span>' + U.esc(et) + '</span><b>no viene</b></span>' : ''); }
  function borr() { return borrador_[foco_.t.id] || (borrador_[foco_.t.id] = {}); }
  function val(n, def) { var b = borr(); return b[n] !== undefined ? b[n] : (def || ''); }
  function marca(k) { return val('ok_' + k) === '1'; }
  function paso(k, t, cuerpo) { return '<li class="mt-paso' + (marca(k) ? ' es-ok' : '') + '"><label><input type="checkbox" class="js-mt-ok" data-k="' + k + '"' + (marca(k) ? ' checked' : '') + ' /><span class="mt-paso__c"></span><b>' + t + '</b></label>' + (cuerpo ? '<div class="mt-paso__d"><div>' + cuerpo + '</div></div>' : '') + '</li>'; }

  function vFoco() {
    var t = foco_.t, l = pendientes(), i = l.map(function (x) { return x.id; }).indexOf(t.id), x = T_[t.tipo], c = { HACER: kHacer, LISTADO: kListado, CRUZAR: kCruzar, COMPROBAR: kCruzar, PLANILLA: kPlanilla, APLICAR: kAplicar, RESPONDER: kDuda, AUTORIZAR: kAutorizar, REVISAR: kMuestra, COMPLETAR: kCompletar }[t.tipo] || kDecidir;
    var r = c(t, foco_.d, foco_.f);
    return '<div class="mt-foco"><div class="mt-foco__top"><button type="button" class="sx2-enlace js-mt-salir">' + U.ico('izquierda', 14) + 'Volver a hoy</button>' + (i !== -1 ? '<span class="sx2-tenue">Tarea ' + (i + 1) + ' de ' + l.length + '</span>' : '') + '<span class="mt-crece"></span>' +
      (i !== -1 && l.length > 1 ? U.boton({ texto: 'Dejar para después', sm: true, variante: 'fantasma', clase: 'js-mt-luego' }) : '') + (foco_.f && !sup() && !(foco_.f.gde && t.tipo !== 'HACER') ? U.boton({ texto: 'Necesito ayuda', sm: true, icono: 'comentario', clase: 'js-mt-ayuda' }) : '') + '</div>' +
      '<header class="mt-foco__cab"><span class="mt-sigue__ico">' + U.ico(x[0], 24) + '</span><div><span class="mt-sigue__et">' + U.esc(x[1] + ' · ' + t.empresa) + '</span><h1 tabindex="-1">' + U.esc(r.titulo) + '</h1><p>' + U.esc(r.sub || '') + '</p></div></header>' +
      '<div class="mt-foco__g"><div class="mt-foco__m">' + r.cuerpo + '</div>' + (r.lado ? '<aside class="mt-foco__l">' + r.lado + '</aside>' : '') + '</div></div>';
  }
  function empresaGde(e) { return 'Entra a <a href="' + GDE + '" target="_blank" rel="noopener">GDE ' + U.ico('enlace', 13) + '</a> con la cuenta de <b>' + U.esc(e.nombre) + '</b> y mira arriba que sea esa empresa. Si no tienes el usuario y la clave, pídelos a la supervisión.'; }
  function buscar(p, n) { return '<div>Menú <b>Ingresos → Personal → Ingreso Personal</b>. Busca por RUT y después por nombre.<div class="mt-cops">' + cop(p.rut, 'RUT') + cop(n, 'Nombre') + '</div></div>'; }
  function ladoFila(f, d, sinResp) {
    var p = f.planilla, cs = d.consultas.filter(function (c) { return c.filas.indexOf(f.fila_id) !== -1 && c.estado !== 'ANULADA' && !(sinResp && c.estado === 'RESPONDIDA'); });
    return (cs.length ? '<section class="mt-caja"><h2>Preguntas de esta persona</h2>' + cs.map(function (c) { return '<div class="mt-qa"><p>' + U.badge(c.interna ? 'Supervisión' : cat('consulta', c.estado), TONO_C[c.estado], true) + '</p><p>' + U.esc(c.texto) + '</p>' + (c.respuesta ? '<div class="mt-nota mt-nota--ok"><b>Respondieron:</b> ' + U.esc(c.respuesta) + '</div>' : '') + '</div>'; }).join('') + '</section>' : '') +
      '<section class="mt-caja"><h2>Lo que dice la planilla</h2><p class="sx2-tenue">Haz clic en un dato para copiarlo.</p><div class="mt-cops mt-cops--col">' + [['Nombre', f.nombre], ['RUT', p.rut + '-' + p.dv], ['Centro', p.cc], ['Cargo', p.car], ['Contrato', f_(p.con)], ['Término', f_(p.fin)], ['Sueldo', plata(p.su)], ['Finiquito', p.fq && p.fq !== 'Activo' ? f_(p.fq) : ''], ['Causal', p.cau]].map(function (x) { return x[1] ? cop(x[1], x[0]) : ''; }).join('') + '</div></section>' +
      (f.hallazgo ? '<section class="mt-caja"><h2>Lo que se encontró</h2><p>' + U.esc(f.hallazgo) + '</p></section>' : '') + '<p>' + U.boton({ texto: 'Abrir la ficha completa', sm: true, variante: 'fantasma', clase: 'js-mt-completa' }) + '</p>';
  }

  // Los pasos del manual; lo que el manual no trae se dice, no se inventa.
  /** Casilla «usé un dato provisorio»: la fila no queda lista hasta cambiarlo por el real. */
  function prov(k) {
    var x = p_.cat.prov.filter(function (y) { return y.id === k; })[0], on = marca('pv_' + k);
    return '<label class="mt-incl"><input type="checkbox" class="js-mt-ok" data-k="pv_' + k + '"' + (on ? ' checked' : '') + ' /><span><b>' + (x.valor ? 'No venía ' + (k === 'afp' ? 'la AFP: puse ' : 'la salud: puse ') + U.esc(x.valor) : 'El cargo no aparece en GDE: puse uno parecido') + '</b><span class="sx2-tenue">Queda provisorio. SIGSO deja escrita la pregunta por el dato real.</span></span></label>' +
      (on && !x.valor ? U.campo('¿Qué cargo pusiste?', entrada('pvv_' + k, val('pvv_' + k), 'maxlength="120"')) : '');
  }
  function provs() { return p_.cat.prov.filter(function (x) { return marca('pv_' + x.id); }).map(function (x) { return { k: x.id, v: x.valor || val('pvv_' + x.id).trim() }; }); }
  function pasosDe(g, f) {
    var p = f.planilla, fijo = /^\d{4}/.test(p.fin || ''), nm = '<p class="mt-nota mt-nota--alerta">El manual no explica este paso. La primera vez, hazlo junto a la supervisión.</p>';
    if (g === 'INGRESAR') return [['a', 'Confirma que no exista', 'Si aparece, aunque sea finiquitada o en otro centro, no la crees: usa «Necesito ayuda».'],
      ['b', '«+ Nuevo Personal»: datos personales', '<div class="mt-cops">' + cop(f.nombre, 'Nombre') + cop(p.rut + p.dv, 'RUT sin puntos ni guion') + '</div><p>El resto está en el Excel de la empresa. Si falta algo, usa el relleno del manual:</p><div class="mt-cops">' + cop('09/09/1999', 'Nacimiento') + cop('PENDIENTE', 'Dirección') + cop('pendiente@gmail.com', 'Email') + cop('9999999', 'Teléfono') + '</div><p>Nacionalidad Chilena, estado civil Soltero.</p>'],
      ['c', 'Asignación familiar: no se completa', 'Presiona «Siguiente».'],
      ['d', 'Salud y banco', 'AFP y salud: las que informó la empresa. Si no vienen, usa el dato provisorio y márcalo aquí:' + prov('afp') + prov('salud') + 'Si no hay cuenta bancaria: Transferencia, Banco Estado, Cuenta Vista y el RUT sin dígito verificador.<div class="mt-cops">' + cop(p.rut, 'N° de cuenta') + '</div>'],
      ['e', 'Contrato y haberes', '<div class="mt-cops">' + cop(fijo ? 'Plazo fijo' : 'Indefinido', 'Tipo') + cop(f_(p.con), 'Fecha contrato e inicio') + (fijo ? cop(f_(p.fin), 'Término') : '') + cop(p.car, 'Cargo') + cop(p.su, 'Sueldo base') + '</div>' + prov('cargo') + '<p>Gratificación Mensual; gratificación anticipada No aplica. Completa hasta «Jornada laboral».</p>'],
      ['g', 'Documentos y firma', 'Modo de firma: <b>Solo asignar en sistema (Personal activo)</b>. Presiona «Crear».'],
      ['h', 'Revisa el centro de costo en la alerta', '<div class="mt-cops">' + cop(p.cc, 'Centro') + '</div>Si está bien, «Ingresar personal». Si no, «Volver a revisar».']];
    if (g === 'FINIQUITAR') return [['a', 'Confirma que la fecha sea posterior al inicio del contrato', 'Si es anterior, no sigas: usa «Necesito ayuda».'], ['b', 'Acciones → Finiquitar', 'Completa artículo y fecha de término.<div class="mt-cops">' + cop(p.cau, 'Causal en la planilla') + cop(/^\d{4}/.test(p.fq || '') ? f_(p.fq) : '', 'Fecha en la planilla') + '</div><p>Si Administración respondió otra fecha o causal, manda la respuesta.</p>'], ['c', 'Presiona «Finiquitar»', 'No se puede deshacer. Mira el nombre una vez más antes de confirmar.']];
    if (g === 'SIN_INGRESO') return [['a', 'Acciones → Sin ingreso', 'Mira el nombre una vez más.'], ['b', 'Confirma con «Sí, realizar acción»', 'Debe aparecer «Completado».']];
    if (g === 'CORREGIR') return [['a', 'Abre la ficha y cambia solo lo indicado arriba', 'No aproveches de cambiar otros datos.'], ['b', 'Guarda los cambios', '']];
    if (g === 'TRASLADAR') return [['a', 'Traslada al centro correcto', nm + '<div class="mt-cops">' + cop(p.cc, 'Centro') + '</div>']];
    if (g === 'FIRMA_INGRESO') return [['a', 'Acciones → Firma ingreso', nm], ['b', 'Mira que la persona quede «Activo»', '']];
    if (g === 'ACTIVAR') return [['a', 'Usa «Activar personal» y carga el contrato nuevo', nm + '<p>No crees una ficha nueva.</p>']];
    return [['a', 'Cambia el RUT de la ficha', nm + '<div class="mt-cops">' + cop(p.rut + '-' + p.dv, 'RUT') + '</div>']];
  }
  var HECHO = { INGRESAR: 'Ingresada en GDE', CORREGIR: 'Datos corregidos', FINIQUITAR: 'Finiquitada', SIN_INGRESO: 'Marcada «Sin ingreso»', TRASLADAR: 'Trasladada de centro', ACTIVAR: 'Activada con el contrato nuevo', CAMBIAR_RUT: 'RUT cambiado', FIRMA_INGRESO: 'Firma de ingreso completada' };
  function clavesHacer(f) { var l = ['gde', 'bus']; f.gestiones.forEach(function (g) { pasosDe(g, f).forEach(function (x) { l.push(g + x[0]); }); }); return l.concat('ver'); }
  function kHacer(t, d, f) {
    var N = 2, cs = d.consultas.filter(function (c) { return c.filas.indexOf(f.fila_id) !== -1 && c.abierta; }), resp = cs.filter(function (c) { return c.estado === 'RESPONDIDA'; }), falta = cs.filter(function (c) { return c.estado === 'ENVIADA' || c.estado === 'POR_ENVIAR'; });
    var lista = clavesHacer(f), listo = lista.every(marca), n = lista.filter(marca).length;
    var h = '<section class="mt-hay"><h2>Lo que hay que hacer</h2><p>' + U.esc(f.hacer || t.detalle) + '</p><p class="mt-linea">' + f.gestiones.map(function (g) { return U.badge(cat('gestiones', g), 'primario', true); }).join('') + (t.autorizada ? U.badge('Autorizada por ' + quien(f.aut_por), 'ok', true) : '') + '</p>' + (f.aut === 'AUTORIZADA' && f.decision_obs ? '<div class="mt-nota"><b>Nota de la supervisión:</b> ' + U.esc(f.decision_obs) + '</div>' : '') +
      (falta.length ? '<div class="mt-nota mt-nota--alerta">Haz solo lo que está claro. Queda ' + cuantas(falta.length, 'pregunta', 'preguntas') + ' sin responder: ' + U.esc(falta.map(function (c) { return c.asunto; }).join(', ')) + '. Esos datos no los toques todavía.</div>' : '') + '</section>' +
      '<div class="mt-prog">' + U.barra(n * 100 / lista.length, 'ok') + '<span>' + n + ' de ' + lista.length + ' pasos</span></div><ol class="mt-pasos">' + paso('gde', 'Entra a la empresa correcta', empresaGde(d.empresa)) + paso('bus', 'Busca a la persona', buscar(f.planilla, f.nombre)) +
      f.gestiones.map(function (g) { return (f.gestiones.length > 1 ? '<li class="mt-paso__sep">' + U.esc(cat('gestiones', g)) + '</li>' : '') + pasosDe(g, f).map(function (x) { return paso(g + x[0], x[1], x[2]); }).join(''); }).join('') +
      paso('ver', 'Vuelve a abrir la ficha y confirma que quedó guardado', f.gestiones.indexOf('INGRESAR') !== -1 ? 'Compara nombre, RUT, centro, tipo de contrato, fechas, sueldo, cargo, AFP, salud y cuenta.' : 'Mira que el cambio esté y que lo demás siga igual.') + '</ol>' +
      '<section class="mt-fin"' + (listo ? '' : ' data-falta="1"') + '><h2>Déjalo registrado</h2>' + (listo ? '' : '<p class="sx2-tenue">Marca todos los pasos para poder terminar.</p>') + U.campo('Qué hiciste', area('hecho', val('hecho', f.gestiones.map(function (g) { return HECHO[g]; }).join('. ') + '. Volví a abrir la ficha y quedó guardado.'), 2)) + U.campo('Qué día', '<input class="sx2-input" type="date" name="gestion_en" max="' + p_.hoy + '" value="' + U.esc(val('gestion_en', p_.hoy)) + '" />') +
      (resp.length && !falta.length ? '<label class="mt-incl"><input type="checkbox" class="js-mt-ok" data-k="apl"' + (marca('apl') ? ' checked' : '') + ' /><span><b>También quedó aplicado lo que respondieron</b><span class="sx2-tenue">Si no, déjalo sin marcar y te lo volveré a mostrar.</span></span></label>' : '') +
      '<div class="dp-acciones">' + U.boton({ texto: 'No era esto: decidir de nuevo', sm: true, variante: 'fantasma', clase: 'js-mt-redecidir' }) + U.boton({ texto: 'Terminé, seguir', icono: 'check', variante: 'primario', clase: 'js-mt-terminar mt-grande', deshabilitado: !listo }) + '</div></section>';
    return { titulo: f.nombre, sub: f.gestiones.map(function (g) { return cat('gestiones', g); }).join(' y ') + ' en GDE, paso a paso.', cuerpo: h, lado: ladoFila(f, d) };
  }
  // Comparar y decidir son la misma pantalla: si ya se comparó, parte directo en la decisión.
  function kDecidir(t, d, f) {
    var cr = conCruce(f), sg = sembrar(t, f, d);
    var comparar = !cr && (foco_.t.tipo === 'COMPARAR' || !f.est_gde || Object.keys(f.chk).length < p_.cat.datos.length), p = f.planilla, est = val('est_gde', f.est_gde), nf = est === 'NO_ESTA' || est === 'FALTA_CONTRATO', k = 0, h = '';
    var dato = { nombre: f.nombre + ' · ' + p.rut + '-' + p.dv, centro: p.cc, tipo: /^\d{4}/.test(p.fin || '') ? 'Hasta ' + f_(p.fin) : p.fin, fecha: f_(p.con), sueldo: plata(p.su), cargo: p.car };
    var H = function (x) { k += 1; return '<span class="mt-paso__h">' + (cr ? '' : '<i>' + k + '</i>') + '<b>' + x + '</b></span>'; };
    var resp = d.consultas.filter(function (c) { return c.estado === 'RESPONDIDA' && c.filas.indexOf(f.fila_id) !== -1; });
    if (t.detalle && t.tipo !== 'COMPARAR' && !resp.length) h += '<div class="mt-nota ' + (t.tipo === 'RECHAZADA' || t.tipo === 'DEVUELTA' ? 'mt-nota--critico' : '') + '"><b>' + U.esc(t.tipo === 'RECHAZADA' ? 'Motivo de la supervisión: ' : t.tipo === 'DEVUELTA' ? 'Hay que corregir: ' : '') + '</b>' + U.esc(t.detalle) + '</div>';
    if (resp.length) h += '<section class="mt-hay"><h2>Llegó la respuesta</h2>' + resp.map(function (c) { return '<div class="mt-qa"><p>' + U.esc(c.texto) + '</p><div class="mt-nota mt-nota--ok"><b>Respondieron:</b> ' + U.esc(c.respuesta) + '</div></div>'; }).join('') + (f.hacer ? '<p class="sx2-tenue">Se había anotado: ' + U.esc(f.hacer) + '</p>' : '') + '</section>';
    h += notaProv(f);
    if (cr) h += ladoALado(f);
    h += '<ol class="mt-pasos">';
    if (comparar) {
      h += '<li class="mt-paso">' + H('Búscala en GDE por RUT y por nombre') + '<div class="mt-paso__d"><p>' + empresaGde(d.empresa) + '</p>' + buscar(p, f.nombre) + '<div class="mt-ests">' + p_.cat.est_gde.map(function (x) { return '<label class="mt-est"><input type="radio" name="est_gde" class="js-mt-re" value="' + x.id + '"' + (est === x.id ? ' checked' : '') + ' /><span>' + U.esc({ ACTIVO: 'Está activa', FINIQUITADO: 'Está finiquitada', NO_ESTA: 'No está', OTRO_CONTRATO: 'Está con otro contrato', FALTA_CONTRATO: 'Está, pero falta este contrato', SIN_INGRESO: 'Dice «Sin ingreso»', POSTERGADO: 'Está postergada', TRASLADO_PENDIENTE: 'Tiene un traslado por firmar' }[x.id]) + '</span></label>'; }).join('') + '</div></div></li>';
      if (est && !nf) h += '<li class="mt-paso">' + H('Compara los 8 datos con la planilla') + '<div class="mt-paso__d">' + p_.cat.datos.map(function (x) {
        var v = val('chk_' + x.id, f.chk[x.id]);
        return '<fieldset class="mt-chk"><legend><b>' + U.esc(x.nombre) + '</b><span class="sx2-tenue">' + (dato[x.id] === undefined ? '' : 'Planilla: <strong>' + U.esc(dato[x.id] || 'no viene') + '</strong> · ') + U.esc(FIJARSE[x.id]) + '</span></legend><span class="mt-ops">' + p_.cat.chk.filter(function (c) { return c.id !== 'SIN_VER' || v === 'SIN_VER'; }).map(function (c) { return '<label class="mt-op mt-op--' + c.id + '"><input type="radio" class="js-mt-re" name="chk_' + x.id + '" value="' + c.id + '"' + (v === c.id ? ' checked' : '') + ' /><span>' + U.esc(c.nombre) + '</span></label>'; }).join('') + '</span></fieldset>' +
          (v === 'DIFIERE' ? '<input class="sx2-input mt-dice" name="dice_' + x.id + '" maxlength="200" placeholder="¿Qué dice GDE?" aria-label="' + U.esc(x.nombre + ': qué dice GDE') + '" value="' + U.esc(val('dice_' + x.id)) + '" />' : '');
      }).join('') + '</div></li>';
    }
    if (est) {
      var pis = resp.length ? '' : sg ? '<b>' + U.esc(sg.regla) + '</b>' : pistas(p, est, f), s = val('salida'), op = function (id, et, x) { return '<label class="mt-salida"><input type="radio" class="js-mt-re" name="salida" value="' + id + '"' + (s === id ? ' checked' : '') + ' /><span><b>' + et + (sg && sg.salida === id ? ' ' + U.badge('Sugerido', 'primario', true) : '') + '</b><span class="sx2-tenue">' + x + '</span></span></label>'; };
      h += '<li class="mt-paso">' + H('¿Qué corresponde?') + '<div class="mt-paso__d">' + (pis ? '<div class="mt-pista">' + pis + '</div>' : '') + '<div class="mt-salidas">' + op('NADA', 'Nada: está bien', 'GDE ya tiene lo correcto.') + op('GDE', 'Hay que cambiar algo en GDE', 'Tengo todos los datos para hacerlo.') + op('PREGUNTA', 'Falta un dato', 'Se le pregunta a Administración.') + (sup() ? '' : op('AYUDA', 'No estoy seguro', 'Se lo pregunto a la supervisión.')) + '</div>';
      if (s === 'GDE') h += '<span class="sx2-campo__et">¿Qué vas a hacer?</span><div class="mt-gestiones">' + p_.cat.gestiones.map(function (g) { return '<label class="dp-jef"><input type="checkbox" class="js-mt-g" data-k="' + g.id + '"' + (val('g_' + g.id, f.gestiones.indexOf(g.id) !== -1 ? '1' : '') === '1' ? ' checked' : '') + ' /><span><b>' + U.esc(g.nombre) + '</b>' + (g.autoriza ? '<span class="sx2-tenue">Pide permiso</span>' : '') + '</span></label>'; }).join('') + '</div>' + U.campo('Escríbelo como instrucción', area('hacer', val('hacer', resp.length ? '' : f.hacer), 2, 'Corregir el sueldo a $553.553.')) + (otraCosa(sg) ? U.campo('¿Por qué no usas lo sugerido?', area('motivo', val('motivo'), 2)) : '');
      if (s === 'NADA') h += U.campo('¿Por qué está bien?', area('porque', val('porque'), 2, 'Coinciden los ocho datos.'));
      if (s === 'PREGUNTA' || s === 'AYUDA') h += (s === 'PREGUNTA' ? U.campo('Tema', entrada('asunto', val('asunto'), 'maxlength="160" placeholder="AFP y salud"')) : '') + U.campo('Motivo', '<select class="sx2-input js-mt-re" name="mdu">' + ops(p_.cat.dudas, val('mdu', motivoDe(f, est)), 'Sin motivo') + '</select>') + yaRespondido(d.respuestas, val('mdu', motivoDe(f, est))) + U.campo(s === 'AYUDA' ? '¿Qué duda tienes?' : 'Pregunta', area('pregunta', val('pregunta'), 3, s === 'AYUDA' ? 'Cuenta qué viste en GDE y qué te hace dudar.' : '¿Cuál es la AFP y el sistema de salud de…?'), s === 'PREGUNTA' ? 'Se junta con las demás preguntas de la empresa en un solo correo.' : '');
      h += (s ? U.boton({ texto: s === 'GDE' ? 'Guardar y hacerlo' : 'Guardar y seguir', icono: 'check', variante: 'primario', clase: 'js-mt-decidir mt-grande' }) : '') + '</div></li>';
    }
    return { titulo: f.nombre, sub: t.tipo === 'COMPARAR' ? 'Quedan ' + cuantas(t.n, 'trabajador', 'trabajadores') + ' por comparar en esta empresa.' : 'Lee lo que hay y elige qué corresponde.', cuerpo: h + '</ol>', lado: ladoFila(f, d, true) };
  }
  function kListado(t, d) {
    return { titulo: '¿Hay alguien activo en GDE que no venga en la planilla?', sub: 'Es lo que pide el manual al terminar cada empresa.', cuerpo: '<ol class="mt-pasos">' + paso('gde', 'Entra a la empresa correcta', empresaGde(d.empresa)) + paso('l', 'Abre Ingresos → Personal → Ingreso Personal', 'Mira solo a las personas activas.') + paso('c', 'Compáralas con la planilla', 'La planilla trae ' + cuantas(d.empresa.total, 'fila', 'filas') + '. <button type="button" class="sx2-enlace js-mt-ir" data-emp="' + U.esc(d.empresa.empresa_id) + '">Ver los nombres</button>') + '</ol>' +
      '<section class="mt-fin"><h2>¿Qué encontraste?</h2>' + (d.fuera.length ? '<p>Anotadas: ' + U.esc(d.fuera.map(function (x) { return x.nombre; }).join(', ')) + '.</p>' : '') + '<div class="dp-acciones">' + U.boton({ texto: 'Agregar una persona', icono: 'nueva', clase: 'js-mt-fuera-nueva' }) + (d.fuera.length ? U.boton({ texto: 'La lista está completa', icono: 'check', variante: 'primario', clase: 'js-mt-lst', datos: { v: 'ENTREGADO' } }) : U.boton({ texto: 'No sobra nadie', icono: 'check', variante: 'primario', clase: 'js-mt-lst', datos: { v: 'NO_HAY' } })) + '</div></section>' };
  }
  function kPlanilla(t, d) { return { titulo: 'Carga la planilla de ' + d.empresa.nombre, sub: 'Viene en el correo de Administración, en Excel.', cuerpo: '<ol class="mt-pasos">' + paso('a', 'Abre el Excel de la empresa', 'Cuenta cuántas filas de trabajadores trae.') + paso('b', 'Selecciona desde los títulos hasta la última fila y copia', 'De RUT a CAUSAL.') + '</ol>' + U.boton({ texto: 'Pegar la planilla', icono: 'subir', variante: 'primario', clase: 'js-mt-planilla mt-grande' }) }; }
  function consT(t, d) { return d.consultas.filter(function (c) { return c.consulta_id === t.consulta_id; })[0]; }
  function kAplicar(t, d) { var c = consT(t, d); return { titulo: c.asunto, sub: 'Esta respuesta no cambia el estado de nadie: aplícala y confírmalo.', cuerpo: '<section class="mt-hay"><p>' + U.esc(c.texto) + '</p><div class="mt-nota mt-nota--ok"><b>Respondieron:</b> ' + U.esc(c.respuesta) + '</div></section><ol class="mt-pasos">' + paso('gde', 'Entra a la empresa correcta', empresaGde(d.empresa)) + paso('a', 'Aplica en GDE lo que respondieron, si corresponde', '') + '</ol>' + U.boton({ texto: 'Ya está aplicada', icono: 'check', variante: 'primario', clase: 'js-mt-aplicada mt-grande' }) }; }
  function kCompletar(t, d, f) { return { titulo: f.nombre, sub: 'Falta: ' + f.falta.join(', ') + '.', cuerpo: '<section class="mt-hay"><h2>Qué hacer</h2><p>Abre la ficha, completa lo que falta y guarda.</p>' + U.boton({ texto: 'Abrir la ficha', icono: 'editar', variante: 'primario', clase: 'js-mt-completa' }) + '</section>', lado: ladoFila(f, d) }; }
  // Supervisión
  function kDuda(t, d) {
    var c = consT(t, d), f = d.filas.filter(function (x) { return c.filas.indexOf(x.fila_id) !== -1; })[0]; foco_.f = f;
    return { titulo: c.asunto, sub: 'Pregunta de ' + quien(d.empresa.responsable_email) + '.', cuerpo: '<section class="mt-hay"><p class="mt-texto">' + U.esc(c.texto) + '</p></section>' + U.campo('Tu respuesta', area('resp', val('resp'), 4, 'Di qué hacer, con los datos exactos.')) + (c.interna && c.motivo && c.motivo !== 'OTRO' ? '<label class="mt-incl"><input type="checkbox" class="js-mt-ok" data-k="regla"' + (marca('regla') ? ' checked' : '') + ' /><span><b>Dejarla como regla para casos iguales</b><span class="sx2-tenue">La verá todo el equipo cuando dude por «' + U.esc(cat('dudas', c.motivo)) + '». No escribas nombres ni RUT.</span></span></label>' : '') + U.boton({ texto: 'Responder', icono: 'check', variante: 'primario', clase: 'js-mt-duda mt-grande' }), lado: f ? ladoFila(f, d) : '' };
  }
  function kAutorizar(t, d, f) {
    return { titulo: f.nombre, sub: t.detalle + '. En GDE no se puede deshacer: revisa los datos antes de autorizar.', cuerpo: '<section class="mt-hay"><h2>Qué se va a hacer</h2><p>' + U.esc(f.hacer) + '</p><p class="mt-linea">' + f.gestiones.map(function (g) { return U.badge(cat('gestiones', g), 'primario', true); }).join('') + '</p></section><section class="mt-hay"><h2>Por qué</h2><p>' + U.esc(f.hallazgo) + '</p></section>' + (pistas(f.planilla, f.est_gde, f) ? '<div class="mt-pista">' + pistas(f.planilla, f.est_gde, f) + '</div>' : '') +
      U.campo('Nota (obligatoria si no autorizas)', area('obs', val('obs'), 2)) + '<div class="dp-acciones">' + U.boton({ texto: 'No autorizar', clase: 'js-mt-sup', datos: { accion: 'RECHAZAR' } }) + U.boton({ texto: 'Autorizar y seguir', icono: 'check', variante: 'primario', clase: 'js-mt-sup mt-grande', datos: { accion: 'AUTORIZAR' } }) + '</div>', lado: ladoFila(f, d) };
  }
  function kMuestra(t, d, f) {
    if (!f) return { titulo: 'No quedan fichas por mirar', cuerpo: '' };
    return { titulo: f.nombre, sub: 'Abre su ficha en GDE y confirma que coincide. Faltan ' + t.n + ' de la muestra.', cuerpo: '<section class="mt-hay"><h2>Qué quedó registrado</h2><p>' + U.badge(cat('estados', f.estado), TONO[f.estado]) + '</p><p class="mt-texto">' + U.esc(f.hecho || f.hallazgo || 'Coinciden los datos.') + '</p></section>' + U.campo('Nota (obligatoria si la devuelves)', area('obs', val('obs'), 2)) + '<div class="dp-acciones">' + U.boton({ texto: 'Devolver', clase: 'js-mt-sup', datos: { accion: 'DEVOLVER' } }) + U.boton({ texto: 'Está bien, seguir', icono: 'check', variante: 'primario', clase: 'js-mt-sup mt-grande', datos: { accion: 'APROBAR' } }) + '</div>', lado: ladoFila(f, d) };
  }

  function enviarFoco(btn, accion, d, msg, primero) {
    btn.disabled = true;
    return api(accion, d).then(function (r) { btn.disabled = false; if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; } delete borrador_[foco_.t.id]; return siguiente(typeof msg === 'function' ? msg(r.data) : msg, primero); });
  }
  // Lo que trajo el cruce: planilla y GDE lado a lado, y la acción sugerida ya escrita.
  function conCruce(f) { return !!(f && f.gde) && val('mano') !== '1' && !(f.gde.sug.salida === 'NADA' && !f.gde.basta); }
  function sembrar(t, f, d) {
    var g = conCruce(f) ? f.gde : null, s = g && g.sug, b = borr();
    // Con una respuesta o un rechazo en la mano, lo sugerido por el cruce ya no manda.
    if (!s || t.tipo === 'RECHAZADA' || d.consultas.some(function (c) { return c.filas.indexOf(f.fila_id) !== -1 && (c.estado === 'RESPONDIDA' || c.estado === 'APLICADA'); })) return null;
    if (f.estado !== 'SIN_REVISAR' && f.decision !== 'DEVUELTA') return null;
    if (!b.sembrado) { b.sembrado = '1'; b.salida = s.salida; b.asunto = s.asunto || ''; b.pregunta = s.texto || ''; b.hacer = s.hacer || ''; p_.cat.gestiones.forEach(function (x) { b['g_' + x.id] = s.gestiones.indexOf(x.id) !== -1 ? '1' : ''; }); }
    return s;
  }
  function otraCosa(sg) {
    if (!sg || val('salida') !== 'GDE') return false;
    return sg.salida !== 'GDE' || p_.cat.gestiones.some(function (x) { return (val('g_' + x.id) === '1') !== (sg.gestiones.indexOf(x.id) !== -1); });
  }
  function comparacion(f) {
    var p = f.planilla, g = f.gde, c = g.gde, D = {}, tiene = function (k) { return g.cols.indexOf(k) !== -1; }, est = function (x) { return x ? cat('est_gde', x) || (x === 'TRASLADO' ? 'Traslado' : x) : ''; };
    g.dif.forEach(function (x) { D[x.id] = 1; });
    var fq = /^\d{4}/.test(p.fq || ''), esp = fq ? 'Finiquitado' : /sin ingreso/i.test(p.fq || '') ? 'Sin ingreso' : 'Activo';
    var F = [['Nombre', 'nom', f.nombre, c && c.nom, 'nombre'], ['RUT', 'rut', p.rut + '-' + p.dv, c && c.rut + '-' + c.dv, 'rut'], ['Estado', 'est', esp, c && est(c.est), 'estado'], ['Fecha de contrato', 'con', f_(p.con), c && f_(c.con), 'fecha'], ['Centro de costo', 'cc', p.cc, c && c.cc, 'centro'],
      ['Fin de plazo', 'ter', f_(p.fin), c && f_(c.fin), 'plazo'], ['Finiquito', 'ter', fq ? f_(p.fq) : '', c && f_(c.fq), 'finiquito'], ['Causal', 'cau', p.cau, c && c.cau, 'causal'], ['Cargo', 'car', p.car, c && c.car, 'cargo'], ['Sueldo', 'su', plata(p.su), c && plata(c.su), 'sueldo']];
    return F.filter(function (x) { return x[2] || x[3]; }).map(function (x) {
      var no = c && !tiene(x[1]) && !x[3];
      return '<tr' + (D[x[4]] ? ' class="mt-dif"' : '') + '><th scope="row">' + x[0] + '</th><td>' + (x[2] ? U.esc(x[2]) : '<span class="sx2-tenue">No viene</span>') + '</td><td>' + (!c ? '<span class="sx2-tenue">—</span>' : no ? '<span class="sx2-tenue">No viene en el listado</span>' : x[3] ? U.esc(x[3]) : '<span class="sx2-tenue">Vacío</span>') + (D[x[4]] ? ' ' + U.badge('Distinto', 'critico', true) : '') + '</td></tr>';
    }).join('');
  }
  var RES = { COINCIDE: ['Coincide', 'ok'], DIFIERE: ['Difiere', 'critico'], NO_ESTA: ['No está en GDE', 'alerta'], FALTA_CONTRATO: ['Falta este contrato', 'alerta'] };
  function resBadge(g) { return U.badge(RES[g.r][0], RES[g.r][1]) + (g.por === 'NOMBRE' ? ' ' + U.badge('Se encontró por nombre', 'critico', true) : ''); }
  function ladoALado(f) {
    var g = f.gde, ot = (g.otros || []).filter(function (x) { return x.est !== 'TRASLADO'; });
    return '<section class="mt-hay"><h2>Planilla y GDE, lado a lado</h2><p class="mt-linea">' + resBadge(g) + '<span class="sx2-tenue">Cruce del ' + U.esc(hora_(g.en)) + '</span></p>' + tabla(['Dato', 'Planilla', 'GDE'], comparacion(f)).replace('mt-tabla', 'mt-tabla mt-lados') +
      (g.doble ? '<p class="mt-nota mt-nota--critico"><b>Tiene otra ficha</b> con el RUT ' + U.esc(g.doble.rut + '-' + g.doble.dv) + '.</p>' : '') +
      (ot.length ? '<details class="mt-det"' + (g.r === 'FALTA_CONTRATO' ? ' open' : '') + '><summary>' + cuantas(ot.length, 'otro contrato en GDE', 'otros contratos en GDE') + '</summary><ul class="mt-otros">' + ot.map(function (x) { return '<li><b>' + U.esc(f_(x.con) || 'Sin fecha') + '</b> · ' + U.esc(x.cc || 'Sin centro') + ' · ' + U.esc((cat('est_gde', x.est) || x.est) + (x.fq ? ' el ' + f_(x.fq) : '') + (x.cau ? ' (' + x.cau + ')' : '')) + '</li>'; }).join('') + '</ul></details>' : '') +
      '<p class="sx2-tenue mt-pie">¿En la ficha de GDE ves otra cosa? <button type="button" class="sx2-enlace js-mt-mano">Comparar a mano</button></p></section>';
  }

  // El cruce: se carga el listado, se mira el resultado y recién ahí se guarda.
  function kCruzar(t, d) {
    var e = d.empresa, v = foco_.previa, seg = !!e.cruce_en;
    if (val('mano') === '1') return kListado(t, d);
    var h = '<ol class="mt-pasos">' + paso('gde', 'Entra a la empresa correcta', empresaGde(e)) + paso('l', 'Descarga el listado de personal', 'Menú <b>Ingresos → Personal → Ingreso Personal</b>, botón <b>Excel</b>. Tienen que venir todos: activos y finiquitados.') +
      '<li class="mt-paso"><span class="mt-paso__h"><b>Cárgalo aquí</b></span><div class="mt-paso__d"><label class="sx2-boton ' + (v ? 'sx2-boton--secundario' : 'sx2-boton--primario') + ' mt-archivo">' + U.ico('subir', 16) + '<span>' + (v ? 'Elegir otro archivo' : 'Elegir el archivo') + '</span><input type="file" class="js-mt-archivo" accept=".xlsx,.csv,.txt" /></label>' + (foco_.archivo ? ' <span class="sx2-tenue">' + U.esc(foco_.archivo) + '</span>' : '') +
      '<details class="mt-det"' + (foco_.pegar ? ' open' : '') + '><summary>O pégalo desde Excel</summary><textarea class="sx2-input mt-pegar" name="listado" rows="6" placeholder="Copia desde los títulos hasta la última fila" aria-label="Listado de GDE"></textarea>' + U.boton({ texto: 'Revisar lo pegado', sm: true, clase: 'js-mt-pegado' }) + '</details></div></li></ol>';
    if (v) h += previaCruce(v, e);
    return { titulo: seg ? 'Comprueba con otro cruce' : 'Cruza la planilla con GDE', sub: seg ? 'Con el listado de hoy, SIGSO confirma lo que hiciste y te devuelve lo que no quedó guardado.' : 'La planilla trae ' + cuantas(e.total, 'fila', 'filas') + '. Lo que coincide queda listo; tú revisas solo las diferencias.', cuerpo: h + (seg || v ? '' : '<p class="sx2-tenue">¿No puedes bajar el listado? <button type="button" class="sx2-enlace js-mt-mano">Revisar a mano</button></p>') };
  }
  function cifra(n, t) { return '<div><b>' + n + '</b>' + t + '</div>'; }
  function previaCruce(v, e) {
    var x = v.resumen, seg = !!e.cruce_en;
    return '<section class="mt-hay js-mt-res" tabindex="-1"><h2>Esto es lo que encontró</h2>' + (v.ajeno ? '<p class="mt-nota mt-nota--critico"><b>Solo ' + x.encontrados + ' de ' + x.ruts + ' personas están en ese listado.</b> Mira que sea el de ' + U.esc(e.nombre) + ' y que venga completo.</p>' : '') +
      '<div class="mt-cifras">' + cifra(x.coinciden, 'coinciden') + cifra(x.difieren, 'con datos distintos') + cifra(x.no_estan + x.falta_contrato, 'no están o les falta el contrato') + cifra(x.sobran_abiertos, 'activos fuera de la planilla') + '</div>' +
      '<p class="sx2-tenue">El listado trae ' + cuantas(x.personas_gde, 'persona', 'personas') + ' y ' + cuantas(x.contratos, 'contrato', 'contratos') + '. Compáralo con el total que muestra GDE.' + (v.faltan.length ? ' No trae: ' + U.esc(v.faltan.join(', ').toLowerCase()) + '.' : '') + '</p>' +
      (x.listas || x.revisar ? '<p><b>' + cuantas(x.listas, 'fila queda lista', 'filas quedan listas') + '</b> y ' + cuantas(x.revisar, 'pasa a revisión', 'pasan a revisión') + (x.coinciden > x.listas && !seg ? ', contando las que coinciden pero tienen un aviso, como el plazo vencido' : '') + '.</p>' : '') +
      (seg ? '<p>' + (x.comprobadas ? cuantas(x.comprobadas, 'fila lista sigue coincidiendo', 'filas listas siguen coincidiendo') + '. ' : '') + (x.devueltas ? '<b>' + cuantas(x.devueltas, 'fila vuelve', 'filas vuelven') + ' a tu lista.</b>' : 'Ninguna vuelve a tu lista.') + '</p>' : x.devueltas ? '<p><b>' + cuantas(x.devueltas, 'fila dada por lista no coincide', 'filas dadas por listas no coinciden') + '</b> y vuelve a revisión.</p>' : '') +
      (v.problemas.length ? '<div class="mt-nota mt-nota--alerta"><b>' + cuantas(v.problemas.length, 'línea', 'líneas') + ' del listado con problemas</b><ul>' + v.problemas.slice(0, 8).map(function (q) { return '<li>' + U.esc(q) + '</li>'; }).join('') + (v.problemas.length > 8 ? '<li>y ' + (v.problemas.length - 8) + ' más</li>' : '') + '</ul></div>' : '') +
      (v.filas.length ? tabla(['Trabajador', 'Resultado', 'Qué es distinto'], v.filas.map(function (q) { return '<tr><td class="mt-persona"><b>' + U.esc(q.nombre) + '</b></td><td>' + U.badge(RES[q.r][0], RES[q.r][1]) + '</td><td class="mt-largo">' + U.esc(q.dicho) + '</td></tr>'; }).join('')) : '') +
      U.campo('¿Qué total muestra GDE?', entrada('total_gde', val('total_gde'), 'inputmode="numeric" maxlength="5"'), 'Opcional. Sirve para confirmar que el listado bajó completo.') +
      '<div class="dp-acciones">' + U.boton({ texto: 'Guardar el cruce', icono: 'check', variante: 'primario', clase: 'js-mt-cruce-ok mt-grande' }) + '</div></section>';
  }
  /** Las hojas que traen un título «RUT», como texto con tabulaciones. */
  function leerHojas(a) {
    if (/\.xlsx$/i.test(a.name)) {
      if (!window.SigsoLectorXlsx || typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Este navegador no puede leer Excel. Copia el listado y pégalo.'));
      return SigsoLectorXlsx.leer(a).then(function (hs) {
        var t = hs.map(function (h) { return { hoja: h.hoja, texto: h.filas.map(function (f) { return Array.prototype.map.call(f || [], function (c) { return String(c === null || c === undefined ? '' : c).replace(/[\t\r\n]+/g, ' '); }).join('\t'); }).join('\n') }; });
        var con = t.filter(function (x) { return /(^|[\t\n])\s*(rut|run|r\.u\.t\.?)\b/i.test(x.texto); });
        return con.length ? con : t.slice(0, 1);
      });
    }
    if (!/\.(csv|txt)$/i.test(a.name)) return Promise.reject(new Error('Ese archivo no se puede leer. Ábrelo en Excel y guárdalo como .xlsx, o copia y pega el listado.'));
    return a.arrayBuffer().then(function (b) {
      var x = new TextDecoder('utf-8').decode(b); if (x.indexOf('\ufffd') !== -1) x = new TextDecoder('windows-1252').decode(b);
      x = x.replace(/^\ufeff/, ''); return [{ hoja: '', texto: x.indexOf('\t') !== -1 ? x : x.replace(/;/g, '\t') }];
    });
  }
  function leerArchivo(a) { return leerHojas(a).then(function (h) { return h[0] ? h[0].texto : ''; }); }
  function verCruce(texto, nombre) {
    var fo = foco_; fo.archivo = nombre || ''; fo.pegar = !nombre;
    return api('cruzarMigTrabGde', { empresa_id: fo.t.empresa_id, texto: texto }).then(function (r) {
      if (foco_ !== fo) return;
      fo.previa = r && r.ok ? r.data : null; fo.texto = texto; guardarNombres(); repintarFoco();
      if (!fo.previa) return aviso((r && r.message) || 'No se pudo leer el listado.', 'error');
      var n = raiz_.querySelector('.js-mt-res'); if (n) { n.scrollIntoView({ block: 'start' }); n.focus({ preventScroll: true }); }
    });
  }
  function guardarCruce(btn) {
    guardarNombres(); var id = foco_.t.empresa_id; btn.disabled = true;
    return api('cruzarMigTrabGde', { empresa_id: id, texto: foco_.texto, total_gde: val('total_gde'), confirmar: true }).then(function (r) {
      btn.disabled = false; if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo guardar.', 'error');
      var x = r.data.resumen; delete borrador_[foco_.t.id]; foco_ = null;
      aviso('Cruce guardado. ' + (x.revisar || x.devueltas ? 'Quedan ' + cuantas(x.revisar + x.devueltas, 'fila', 'filas') + ' por revisar.' : 'No quedan diferencias por revisar.'));
      return cargar().then(function () { return abrirEmpresa(id, 'check'); });
    });
  }

  function guardarDecision(btn, usar) {
    var f = foco_.f, mdu = val('mdu', motivoDe(foco_.f, val('est_gde', foco_.f.est_gde))), cr = conCruce(f), sug = cr && f.gde.sug, mot = '', s = val('salida'), est = val('est_gde', f.est_gde), nf = est === 'NO_ESTA' || est === 'FALTA_CONTRATO', chk = {}, dif = [], sinDecir = '';
    p_.cat.datos.forEach(function (x) { var v = val('chk_' + x.id, f.chk[x.id]); if (v) chk[x.id] = v; var dc = val('dice_' + x.id).trim(); if (v === 'DIFIERE' && val('chk_' + x.id) === 'DIFIERE' && !dc) sinDecir = x.nombre; if (dc && v === 'DIFIERE') dif.push(x.nombre + ': GDE dice ' + dc + ({ centro: f.planilla.cc, fecha: f_(f.planilla.con), sueldo: plata(f.planilla.su), cargo: f.planilla.car, tipo: f_(f.planilla.fin) }[x.id] ? '; la planilla, ' + { centro: f.planilla.cc, fecha: f_(f.planilla.con), sueldo: plata(f.planilla.su), cargo: f.planilla.car, tipo: f_(f.planilla.fin) }[x.id] : '') + '.'); else if (v === 'FALTA' && !f.chk[x.id]) dif.push('Falta en GDE: ' + x.nombre + '.'); });
    var faltan = p_.cat.datos.filter(function (x) { return !chk[x.id]; }).length;
    if (!nf && faltan && s !== 'AYUDA' && !usar) return aviso('Te ' + (faltan === 1 ? 'falta 1 dato' : 'faltan ' + faltan + ' datos') + ' por comparar.', 'error');
    if (cr) sinDecir = ''; if (otraCosa(sembrar(foco_.t, f, foco_.d))) { mot = val('motivo').trim(); if (!mot) return aviso('Escribe por qué no usas lo sugerido.', 'error'); }
    if (sinDecir) return aviso('Escribe qué dice GDE en «' + sinDecir + '».', 'error');
    var malos = Object.keys(chk).some(function (k) { return chk[k] === 'DIFIERE' || chk[k] === 'FALTA'; });
    var d = { fila_id: f.fila_id, version: f.version, est_gde: est, chk: chk, hallazgo: [f.hallazgo, dif.join(' '), mot && 'No se usó lo sugerido: ' + mot].filter(Boolean).join('\n') || (nf ? 'No está en GDE.' : '') };
    if (usar) return enviarFoco(btn, 'preguntarMigTrabFila', Object.assign(d, { motivo: mdu, usar: usar, asunto: cat('dudas', mdu), texto: val('pregunta').trim() || textoDuda(mdu, f) }), 'Respuesta aplicada a esta persona. Ahora decide qué hacer.', 'DECIDIR:' + f.fila_id);
    if (s === 'NADA') {
      if (!val('porque').trim()) return aviso('Escribe por qué está bien.', 'error');
      if (malos && !f.consultas.some(function (c) { return c.estado === 'RESPONDIDA' || c.estado === 'APLICADA'; })) return aviso('Hay datos que no coinciden. Elige «Hay que cambiar algo en GDE» o «Falta un dato».', 'error');
      Object.keys(chk).forEach(function (k) { if (chk[k] !== 'NA' && chk[k] !== 'SIN_VER') chk[k] = 'OK'; });
      if (f.prov.length && f.consultas.some(function (c) { return c.estado === 'RESPONDIDA' || c.estado === 'APLICADA'; })) d.prov = [];
      d.estado = 'CORRECTO'; d.gestiones = []; d.hallazgo = [d.hallazgo, val('porque').trim()].filter(Boolean).join('\n');
      return enviarFoco(btn, 'guardarMigTrabFila', d, 'Lista. Una menos.');
    }
    if (s === 'GDE') {
      d.gestiones = p_.cat.gestiones.filter(function (g) { return val('g_' + g.id, f.gestiones.indexOf(g.id) !== -1 ? '1' : '') === '1'; }).map(function (g) { return g.id; }); d.hacer = val('hacer', f.consultas.some(function (c) { return c.estado === 'RESPONDIDA'; }) ? '' : f.hacer).trim();
      if (!d.gestiones.length) return aviso('Elige qué vas a hacer en GDE.', 'error');
      if (!d.hacer) return aviso('Escribe la instrucción, con los datos exactos.', 'error');
      if (!d.hallazgo) d.hallazgo = d.hacer;
      d.estado = 'POR_HACER';
      return enviarFoco(btn, 'guardarMigTrabFila', d, function (r) { return r.aut === 'PEDIDA' ? 'Guardado. La supervisión tiene que autorizarlo: sigue con otra tarea.' : r.falta && r.falta.length ? 'Guardado. Falta: ' + r.falta.join(', ') + '.' : 'Guardado. Ahora hazlo en GDE.'; }, 'HACER:' + f.fila_id);
    }
    var ay = s === 'AYUDA', q = val('pregunta').trim();
    if (!q || (!ay && !val('asunto').trim())) return aviso(ay ? 'Cuenta cuál es tu duda.' : 'Completa el tema y la pregunta.', 'error');
    return enviarFoco(btn, 'preguntarMigTrabFila', Object.assign(d, { motivo: mdu, asunto: ay ? 'Duda: ' + f.nombre : val('asunto'), texto: q, interna: ay, prioridad: sug && sug.urgente ? 'URGENTE' : 'MEDIA' }), ay ? 'La supervisión recibió tu duda. Sigue con otra tarea.' : 'Pregunta guardada. La supervisión la manda en el próximo correo.');
  }
  function guardarNombres() {
    // Lo escrito en la tarea se recuerda aunque la pantalla se vuelva a dibujar.
    if (!foco_ || !raiz_) return; var b = borr();
    [].forEach.call(raiz_.querySelectorAll('.mt-foco input[name], .mt-foco textarea[name], .mt-foco select[name]'), function (x) { if (x.type === 'radio') { if (x.checked) b[x.name] = x.value; } else if (x.value !== x.defaultValue || b[x.name] !== undefined) b[x.name] = x.value; });
  }
  function clicFoco(es, at, el) {
    var b, t = foco_.t, d = foco_.d, f = foco_.f;
    if (es('js-mt-salir')) { guardarNombres(); foco_ = null; pintar(); window.scrollTo(0, 0); return cargar(); }
    if (es('js-mt-luego')) { guardarNombres(); luego_.push(t.id); return siguiente('Queda para después: sigue en tu lista.'); }
    if (es('js-mt-completa')) { emp_ = d; return fFila(f); }
    if ((b = es('js-mt-terminar'))) { guardarNombres(); return enviarFoco(b, 'terminarMigTrabFila', { fila_id: f.fila_id, version: f.version, prov: f.gestiones.indexOf('INGRESAR') !== -1 ? provs() : [], verificado: marca('ver'), respuesta_aplicada: marca('apl'), hecho: raiz_.querySelector('[name=hecho]').value, gestion_en: raiz_.querySelector('[name=gestion_en]').value }, function (r) { return r.provisorio ? 'Ingresada con un dato provisorio. La pregunta va en el próximo correo a Administración.' : r.estado === 'HECHO' ? 'Lista. Una menos.' : r.por_aplicar ? 'Guardado. Falta decidir qué hacer con la respuesta.' : 'Guardado. Queda esperando la respuesta que falta.'; }); }
    if (es('js-mt-redecidir') || es('js-mt-ayuda')) { guardarNombres(); foco_.t = Object.assign({}, t, { tipo: 'DECIDIR', id: 'DECIDIR:' + f.fila_id, detalle: '' }); if (es('js-mt-ayuda')) borr().salida = 'AYUDA'; if (es('js-mt-ayuda') && !f.est_gde && !val('est_gde')) return U.formulario({ titulo: 'Pedir ayuda', campos: U.campo('¿Qué duda tienes?', area('q', '', 4, 'Cuenta qué viste en GDE y qué te hace dudar.')), boton: 'Enviar', aviso: 'La supervisión recibió tu duda.', enviar: function (v) { return api('preguntarMigTrabFila', { fila_id: f.fila_id, version: f.version, asunto: 'Duda: ' + f.nombre, texto: v.q, interna: true }); }, listo: function () { siguiente('Sigue con otra tarea mientras te responden.'); } }); pintar(); return window.scrollTo(0, 0); }
    if (es('js-mt-mano')) { guardarNombres(); borr().mano = '1'; return repintarFoco(); }
    if ((b = es('js-mt-pegado'))) { var pg = raiz_.querySelector('[name=listado]').value; if (!pg.trim()) return aviso('Pega el listado primero.', 'error'); return verCruce(pg); }
    if ((b = es('js-mt-cruce-ok'))) return guardarCruce(b);
    if ((b = es('js-mt-decidir'))) { guardarNombres(); return guardarDecision(b); }
    if ((b = es('js-mt-lst'))) return enviarFoco(b, 'guardarMigTrabEmpresa', { empresa_id: t.empresa_id, listado: at('v') }, 'Listo.');
    if ((b = es('js-mt-aplicada'))) return enviarFoco(b, 'moverMigTrabConsulta', { consulta_id: t.consulta_id, accion: 'APLICAR' }, 'Listo.');
    if ((b = es('js-mt-duda'))) return enviarFoco(b, 'moverMigTrabConsulta', { consulta_id: t.consulta_id, accion: 'RESPONDER', regla: marca('regla'), respuesta: raiz_.querySelector('[name=resp]').value }, 'Respondido. Ya puede seguir.');
    if ((b = es('js-mt-sup'))) { var ac = at('accion'), o = raiz_.querySelector('[name=obs]'); if (!o.value.trim() && (ac === 'RECHAZAR' || ac === 'DEVOLVER')) { o.focus(); return aviso('Escribe el motivo.', 'error'); } return enviarFoco(b, 'decidirMigTrabFila', { fila_id: f.fila_id, version: f.version, accion: ac, observacion: o.value }, { AUTORIZAR: 'Autorizada.', RECHAZAR: 'No autorizada: verá tu motivo.', APROBAR: 'Aprobada.', DEVOLVER: 'Devuelta.' }[ac], ac === 'APROBAR' ? t.id : ''); }
    return false;
  }
  function repintarFoco() { var y = window.scrollY; pintar(); window.scrollTo(0, y); }
  function copiar(v, msg) { return navigator.clipboard.writeText(v).then(function () { aviso(msg || 'Copiado.'); }, function () { aviso('No se pudo copiar. Selecciónalo a mano.', 'error'); }); }

  function item(b, t, s, d) {
    return '<li><button type="button" class="mt-item js-mt-ir"' + U.datos(d) + '><span class="mt-item__b">' + b + '</span><span class="mt-item__t"><b>' + U.esc(t) + '</b><span class="sx2-tenue">' + U.esc(s) + '</span></span>' + U.ico('derecha', 14) + '</button></li>';
  }
  function lista(h, vacio) { return h ? '<ul class="mt-lista">' + h + '</ul>' : '<p class="sx2-tenue mt-nada">' + U.esc(vacio) + '</p>'; }

  // --- Recepción, reparto y preguntas (25-12-2026) -------------------------------------------------------------
  // z_ guarda lo que se va escribiendo en estas pantallas, para que no se pierda al volver a dibujarlas.
  var lote_ = null, z_ = {}, vueltaL_ = 0, dibujada_ = '';
  function zv(k, def) { return z_[k] !== undefined ? z_[k] : (def === undefined ? '' : def); }
  function barraF(iso) { return f_(iso).replace(/-/g, '/'); }
  function saludo(n) { n = String(n || '').trim().split(/\s+/)[0]; return n ? 'Hola, ' + n + ':' : 'Hola:'; }
  function nombres(l, max) { max = max || 12; return l.slice(0, max).join(', ') + (l.length > max ? ' y ' + (l.length - max) + ' más' : ''); }
  function sinAsignar() { return p_.empresas.filter(function (e) { return !e.responsable_email && e.total && e.estado !== 'CERRADA'; }); }
  function botonArchivo(texto, clase, mas, primario) { return '<label class="sx2-boton ' + (primario ? 'sx2-boton--primario' : 'sx2-boton--secundario sx2-boton--sm') + ' mt-archivo">' + U.ico('subir', 16) + '<span>' + U.esc(texto) + '</span><input type="file" class="' + clase + '" accept=".xlsx,.csv,.txt" ' + (mas || '') + ' /></label>'; }
  function vAvisos(l) {
    return '<ul class="mt-avl">' + l.map(function (v) { return '<li>' + U.badge(v.texto, v.pide ? 'alerta' : 'neutro', true) + (v.personas.length && !/^Ninguna/.test(v.texto) ? '<span class="sx2-tenue">' + U.esc(nombres(v.personas, 4)) + '</span>' : '') + '</li>'; }).join('') + '</ul>';
  }

  function sumarArchivos(fs, nombre) {
    var L = lote_, malos = [];
    return Promise.all(fs.map(function (a) {
      return leerHojas(a).then(function (hs) {
        var base = a.name.replace(/\.[^.]+$/, '').replace(/^copia de /i, '').replace(/\s*\(\d+\)$/, '').replace(/_+/g, ' ').trim();
        hs.forEach(function (h) { L.items.push({ nombre: nombre || (hs.length > 1 ? h.hoja : base), archivo: a.name + (hs.length > 1 ? ' · ' + h.hoja : ''), texto: h.texto, modo: '' }); });
      }, function (e) { malos.push(a.name + ': ' + (e.message || 'no se pudo leer')); });
    })).then(function () { if (malos.length) aviso(malos.join(' '), 'error'); if (lote_ === L) { L.previa = null; return revisarLote(true); } });
  }
  function datosLote() {
    var L = lote_; L.items = L.items.filter(function (x) { return x.nombre || x.texto; });
    return { lote_id: L.lote_id, recibido: L.recibido, remitente: L.remitente, remitente_email: L.remitente_email, asunto: L.asunto, nota: L.nota, empresas: L.items };
  }
  /** solo: se revisa sin que lo pidan, así que no reclama por lo que todavía no se escribe. */
  function revisarLote(solo) {
    var L = lote_, v = ++vueltaL_, y = window.scrollY, dib = function () { pintar(); window.scrollTo(0, y); };
    if (solo && (!L.items.length || (!L.lote_id && !String(L.remitente || '').trim()))) return dib();
    return api('registrarMigTrabLote', datosLote()).then(function (r) {
      if (lote_ !== L || v !== vueltaL_) return;
      L.previa = r && r.ok ? r.data : null; L.error = L.previa ? '' : (r && r.message) || 'No se pudo revisar.'; dib();
    });
  }
  function guardarLote(btn) {
    btn.disabled = true;
    return api('registrarMigTrabLote', Object.assign(datosLote(), { confirmar: true })).then(function (r) {
      btn.disabled = false; if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo guardar.', 'error');
      lote_ = null; vista_ = 'recepcion'; z_['ver_' + r.data.lote_id] = '1'; delete z_['falta_' + r.data.lote_id]; aviso('Correo guardado: ' + cuantas(r.data.filas, 'trabajador cargado.', 'trabajadores cargados.'));
      return cargar().then(function () { window.scrollTo(0, 0); });
    });
  }
  function vLoteForm() {
    var L = lote_, P = L.previa, lf = function (n, v, mas) { return '<input class="sx2-input js-mt-lf" name="' + n + '" value="' + U.esc(v || '') + '" ' + (mas || '') + ' />'; };
    var filas = L.items.map(function (x, i) {
      var r = P && P.empresas[i], c = '';
      if (r && r.problema) c = '<p class="mt-nota mt-nota--critico"><b>No se puede guardar así.</b> ' + U.esc(r.problema) + '</p>';
      else if (r) {
        c = '<p class="mt-linea">' + (x.texto ? U.badge(cuantas(r.leidas, 'fila', 'filas'), 'ok', true) : U.badge('Queda anotado que falta su archivo', 'alerta', true)) + (r.existe ? U.badge(r.reemplaza ? 'Cambia las ' + r.actuales + ' que había' : x.texto && r.actuales ? cuantas(r.nuevas, 'nueva', 'nuevas') + ', ' + r.ya_cargadas + ' ya estaban' : 'Ya está en el control', 'info', true) : U.badge('Empresa nueva', 'neutro', true)) + '</p>' +
          (r.parecida ? '<p class="mt-linea"><span>¿Es la misma que <b>' + U.esc(r.parecida) + '</b>?</span>' + U.boton({ texto: 'Sí, usar ese nombre', sm: true, clase: 'js-mt-li-usar', datos: { i: i, v: r.parecida } }) + '</p>' : '') +
          (r.puede_reemplazar && x.texto && r.actuales ? '<label class="mt-incl"><input type="checkbox" class="js-mt-li-modo" data-i="' + i + '"' + (x.modo ? ' checked' : '') + ' /><span><b>Cambiar el Excel anterior por este</b><span class="sx2-tenue">Nadie ha empezado a revisarla.</span></span></label>' : '') +
          (r.avisos.length ? vAvisos(r.avisos) : x.texto ? '<p class="sx2-tenue">Sin avisos.</p>' : '') + (r.faltan.length ? '<p class="sx2-tenue">El Excel no trae: ' + U.esc(r.faltan.join(', ').toLowerCase()) + '.</p>' : '');
      }
      return '<li class="mt-paso mt-li"><div class="mt-li__c"><input class="sx2-input js-mt-li-nom" data-i="' + i + '" value="' + U.esc(x.nombre) + '" maxlength="160" placeholder="Nombre de la empresa" aria-label="Nombre de la empresa" /><span class="sx2-tenue">' + U.esc(x.archivo || 'Sin archivo') + '</span>' + U.boton({ texto: 'Quitar', sm: true, variante: 'fantasma', clase: 'js-mt-li-quitar', datos: { i: i } }) + '</div>' + c + '</li>';
    }).join('');
    return '<button type="button" class="sx2-enlace js-mt-lote-salir">' + U.ico('izquierda', 14) + 'Volver sin guardar</button>' + cab(L.lote_id ? 'Agregar un archivo' : 'Registrar un correo', L.lote_id ? 'Al correo del ' + f_(L.recibido) + ' de ' + L.remitente + '.' : 'SIGSO revisa los Excel antes de guardarlos.') +
      (L.lote_id ? '' : U.card({ titulo: 'El correo', icono: 'correo', cuerpo: '<div class="mt-tres">' + U.campo('¿Quién lo envió?', lf('remitente', L.remitente, 'maxlength="120"')) + U.campo('Su correo', lf('remitente_email', L.remitente_email, 'type="email" placeholder="Opcional"')) + U.campo('Fecha en que llegó', lf('recibido', L.recibido, 'type="date" max="' + p_.hoy + '"')) + '</div>' + U.campo('Asunto', lf('asunto', L.asunto, 'maxlength="200" placeholder="Opcional"')) + U.campo('Nota', '<textarea class="sx2-input js-mt-lf" name="nota" rows="2" maxlength="1000" placeholder="Algo que pidieron en el correo y no está en los Excel">' + U.esc(L.nota) + '</textarea>') + '<p class="mt-nota">Los usuarios y claves de GDE no se anotan aquí: van en «Credenciales».</p>' })) +
      U.card({ titulo: 'Empresas', icono: 'empresa', sub: L.items.length ? String(L.items.length) : '', cuerpo: '<p class="sx2-tenue">Un Excel por empresa. Si el correo nombra una empresa y su archivo no llegó, agrégala igual: queda anotado que falta.</p><div class="mt-barra">' + botonArchivo(L.items.length ? 'Elegir más archivos' : 'Elegir los Excel', 'js-mt-lote-arch', 'multiple', !L.items.length) + U.boton({ texto: 'Agregar empresa sin archivo', icono: 'nueva', clase: 'js-mt-lote-sin' }) + '</div>' + (filas ? '<ul class="mt-pasos mt-lis">' + filas + '</ul>' : '') }) +
      (L.error && !P ? '<p class="mt-nota mt-nota--critico" role="alert">' + U.esc(L.error) + '</p>' : '') +
      (L.items.length ? '<div class="mt-barra"><span class="mt-crece sx2-tenue">' + (P ? cuantas(P.filas, 'trabajador por cargar', 'trabajadores por cargar') + (P.sin_archivo ? ' · ' + cuantas(P.sin_archivo, 'empresa sin archivo', 'empresas sin archivo') : '') + '. Lo que falta lo pides de una vez después de guardar.' : 'Revisa antes de guardar.') + '</span>' + U.boton({ texto: P ? 'Guardar' : 'Revisar', icono: 'check', variante: 'primario', clase: 'js-mt-lote-ok mt-grande', deshabilitado: !!(P && P.con_problemas) }) + '</div>' : '');
  }

  function textoFalta(l) {
    var L = [saludo(l.remitente), '', 'Recibimos el correo del ' + barraF(l.recibido) + ' con el personal para GDE. Para ' + (l.pedido_en ? 'avanzar todavía' : 'empezar') + ' nos falta:', ''];
    l.empresas.filter(function (e) { return e.falta_archivo || e.avisos.some(function (v) { return v.pide; }); }).forEach(function (e, i) {
      L.push((i + 1) + '. ' + e.nombre + ':' + (e.falta_archivo ? ' no llegó el archivo.' : '')); if (e.falta_archivo) return;
      e.avisos.filter(function (v) { return v.pide; }).forEach(function (v) { L.push('   - ' + v.texto + (v.personas.length && v.n < e.filas ? ': ' + nombres(v.personas) : '') + '.'); });
    });
    return L.concat(['', 'Puedes responder con el número de cada una.', '', 'Muchas gracias.', p_.yo.nombre || '']).join('\n');
  }
  function mensaje(k, txt, para, asunto) {
    return '<div class="mt-cops">' + (para ? cop(para, 'Para') : '') + cop(asunto, 'Asunto') + '</div><textarea class="sx2-input mt-mensaje" data-z="' + k + '" rows="' + Math.min(18, Math.max(9, txt.split('\n').length + 1)) + '" aria-label="Mensaje para Administración">' + U.esc(zv(k, txt)) + '</textarea>';
  }
  function vRecepcion() {
    var h = vAsignar();
    if (!p_.lotes.length) return h + U.card({ cuerpo: U.vacio({ icono: 'correo', titulo: 'Todavía no hay correos registrados', texto: 'Cuando Administración te mande los Excel, regístralos aquí. SIGSO los revisa y te dice qué falta antes de asignar.' }) });
    return h + p_.lotes.map(function (l, i) {
      var abierto = l.falta || l.sin_asignar || zv('ver_' + l.lote_id) === '1' || !i, filas = l.empresas.reduce(function (n, e) { return n + e.filas; }, 0), con = l.empresas.filter(function (e) { return e.filas; }).length;
      var tit = 'Correo del ' + f_(l.recibido), sub = [l.remitente, l.asunto].filter(Boolean).join(' · ');
      var cuerpo = '<div class="mt-cifras mt-cifras--lote">' + cifra(l.empresas.length, 'empresas en el correo') + cifra(con, 'con su archivo') + cifra(filas, 'trabajadores') + cifra(l.falta, 'con algo por pedir') + '</div>' + (l.nota ? '<p class="mt-nota">' + U.esc(l.nota) + '</p>' : '') +
        tabla(['Empresa', 'Trabajadores', 'Lo que falta', 'Responsable', ''], l.empresas.map(function (e) {
          var pide = e.avisos.some(function (v) { return v.pide; });
          return '<tr><td class="mt-persona"><button type="button" class="sx2-enlace js-mt-empresa" data-id="' + U.esc(e.empresa_id) + '">' + U.esc(e.nombre) + '</button>' + (e.archivo ? '<span class="sx2-tenue dp-nota">' + U.esc(e.archivo) + '</span>' : '') + '</td><td>' + (e.filas || '—') + '</td><td>' + (e.falta_archivo ? U.badge('No llegó el archivo', 'critico', true) : e.avisos.length ? vAvisos(e.avisos) : U.badge('Nada', 'ok', true)) + '</td><td>' + (e.responsable_email ? U.esc(quien(e.responsable_email)) + (e.limite ? '<span class="sx2-tenue dp-nota">hasta el ' + f_(e.limite) + '</span>' : '') : '<span class="sx2-tenue">' + (e.falta_archivo ? 'Cuando llegue el archivo' : 'Sin asignar') + '</span>') + '</td><td><div class="mt-acc">' +
            (e.estado === 'CERRADA' ? '' : botonArchivo(e.falta_archivo ? 'Subir archivo' : 'Subir otro', 'js-mt-falta-arch', 'data-l="' + U.esc(l.lote_id) + '" data-n="' + U.esc(e.nombre) + '"')) + (pide ? U.boton({ texto: 'Ya está resuelto', sm: true, variante: 'fantasma', clase: 'js-mt-lote-res', datos: { id: e.empresa_id, lote: l.lote_id } }) : '') + (e.falta_archivo ? U.boton({ texto: 'Quitar', sm: true, variante: 'fantasma', clase: 'js-mt-lote-quitar', datos: { id: e.empresa_id, lote: l.lote_id } }) : '') + '</div></td></tr>';
        }).join('')) + (l.falta ? '<section class="mt-hay"><h2>' + (l.pedido_en ? (l.insistir ? 'Hay que insistir' : 'Ya lo pediste') : 'Pide lo que falta') + '</h2><p class="sx2-tenue">' + (l.pedido_en ? 'Lo pediste el ' + U.esc(hora_(l.pedido_en)) + (l.dias ? ', hace ' + cuantas(l.dias, 'día hábil', 'días hábiles') : '') + '. El mensaje trae solo lo que sigue faltando.' : 'Un solo mensaje con todo. SIGSO no lo envía: cópialo en tu correo y avisa aquí.') + '</p>' + mensaje('falta_' + l.lote_id, textoFalta(l), l.remitente_email, (l.pedido_en ? 'Pendiente: ' : '') + 'Personal para GDE, correo del ' + barraF(l.recibido)) +
          '<div class="dp-acciones">' + U.boton({ texto: 'Copiar el mensaje', icono: 'copiar', clase: 'js-mt-cop-z', datos: { z: 'falta_' + l.lote_id } }) + U.boton({ texto: l.pedido_en ? 'Ya insistí' : 'Ya lo envié', icono: 'check', variante: l.pedido_en && !l.insistir ? 'secundario' : 'primario', clase: 'js-mt-lote-pedido', datos: { id: l.lote_id } }) + '</div></section>' : '');
      return abierto ? '<div data-lote="' + U.esc(l.lote_id) + '">' + U.card({ i: i + 1, titulo: tit, icono: 'correo', sub: sub, cuerpo: '<div class="mt-lote">' + cuerpo + '</div>' }) + '</div>' : '<details class="mt-plazos"><summary>' + U.ico('correo', 16) + ' <b>' + U.esc(tit) + '</b> <span class="sx2-tenue">' + U.esc(sub + ' · ' + cuantas(l.empresas.length, 'empresa', 'empresas')) + '</span></summary><div class="mt-lote">' + cuerpo + '</div></details>';
    }).join('');
  }
  function vAsignar() {
    var es = sinAsignar(), rev = p_.equipo.filter(function (e) { return e.rol === 'REVISOR'; }); if (!es.length) return '';
    if (!rev.length) return U.card({ titulo: 'Asignar', icono: 'equipo', cuerpo: '<p>Primero agrega en «Equipo» a quienes van a revisar.</p>' });
    var carga = rev.map(function (r) { return { r: r, ya: p_.empresas.filter(function (e) { return e.responsable_email === r.usuario_email && e.estado !== 'CERRADA'; }).reduce(function (n, e) { return n + e.total - e.listas; }, 0), mas: es.filter(function (e) { return zv('asig_' + e.empresa_id) === r.usuario_email; }).reduce(function (n, e) { return n + e.total; }, 0) }; });
    var max = Math.max.apply(null, [1].concat(carga.map(function (c) { return c.ya + c.mas; }))), n = es.filter(function (e) { return zv('asig_' + e.empresa_id); }).length;
    return U.card({ titulo: 'Asignar ' + cuantas(es.length, 'empresa', 'empresas'), icono: 'equipo', cuerpo: '<div class="mt-lote"><p class="sx2-tenue">Reparte mirando los trabajadores, no la cantidad de empresas. La sugerencia deja a cada persona con una carga parecida y la puedes cambiar.</p><ul class="mt-carga">' + carga.map(function (c) {
      return '<li><b>' + U.esc(c.r.nombre) + '</b><span class="mt-seg" role="img" aria-label="' + c.ya + ' pendientes y ' + c.mas + ' por asignar"><i class="sx2-tono-neutro" style="flex-grow:' + c.ya + '"></i><i class="sx2-tono-primario" style="flex-grow:' + c.mas + '"></i><i class="mt-carga__v" style="flex-grow:' + (max - c.ya - c.mas) + '"></i></span><span>' + cuantas(c.ya, 'pendiente', 'pendientes') + (c.mas ? ' + <b>' + c.mas + '</b> = ' + (c.ya + c.mas) : '') + '</span></li>'; }).join('') + '</ul>' +
      tabla(['Empresa', 'Trabajadores', 'Quién la revisa'], es.slice().sort(function (x, y) { return y.total - x.total; }).map(function (e) { return '<tr><td><b>' + U.esc(e.nombre) + '</b>' + (e.avisos.some(function (v) { return v.pide; }) ? '<span class="sx2-tenue dp-nota">Tiene datos por pedir; se puede ir revisando.</span>' : '') + '</td><td>' + e.total + '</td><td><select class="sx2-input js-mt-zr" data-z="asig_' + U.esc(e.empresa_id) + '" aria-label="Quién revisa ' + U.esc(e.nombre) + '">' + ops(p_.equipo.map(function (r) { return { id: r.usuario_email, nombre: r.nombre }; }), zv('asig_' + e.empresa_id), 'Elegir…') + '</select></td></tr>'; }).join('')) +
      '<div class="mt-barra">' + U.boton({ texto: 'Sugerir reparto', icono: 'bombilla', clase: 'js-mt-sugerir' }) + '<label class="mt-plazo"><span>Plazo en días hábiles</span><input class="sx2-input" data-z="dias" inputmode="numeric" maxlength="2" value="' + U.esc(zv('dias', p_.cat.dias_limite)) + '" /></label><span class="mt-crece"></span>' + U.boton({ texto: n ? 'Asignar ' + cuantas(n, 'empresa', 'empresas') : 'Asignar', icono: 'check', variante: 'primario', clase: 'js-mt-asignar', deshabilitado: !n }) + '</div></div>' });
  }

  /** Las preguntas marcadas. Una empresa a medio comparar parte sin marcar, salvo que tenga algo urgente: así sale un solo correo. */
  function elegidasP(ins) {
    return p_.preguntas.map(function (g) {
      var si = zv('va_' + g.empresa_id, ins || !g.por_comparar || g.urgente ? '1' : '0') === '1';
      return { g: g, si: si, todas: g.consultas.filter(function (c) { return ins ? c.insistir : c.estado === 'POR_ENVIAR'; }), todasF: ins ? [] : g.fuera.filter(function (x) { return x.estado === 'POR_INFORMAR'; }) };
    }).filter(function (x) { return x.todas.length || x.todasF.length; }).map(function (x) {
      var va = function (id) { return x.si && zv('no_' + id, '1') === '1'; };
      x.cs = x.todas.filter(function (c) { return va(c.consulta_id); }); x.fs = x.todasF.filter(function (c) { return va(c.fuera_id); }); return x;
    });
  }
  function textoPreg(l, ins) {
    var fe = {}, r = p_.lotes[0]; l.forEach(function (x) { var o = p_.lotes.filter(function (y) { return y.lote_id === x.g.lote_id; })[0]; fe[o ? o.recibido : ''] = 1; if (o) r = o; }); fe = Object.keys(fe);
    var L = [saludo(r && r.remitente), '', ins ? 'Te escribo otra vez por estas preguntas, que quedaron sin respuesta:' : 'Revisamos el personal ' + (fe.length === 1 && fe[0] ? 'del correo del ' + barraF(fe[0]) : 'para GDE') + '. Para terminar necesitamos lo siguiente:', ''];
    l.forEach(function (x) {
      L.push(x.g.empresa.toUpperCase());
      x.cs.forEach(function (c) { var f = c.personas.filter(function (n) { return c.texto.toLowerCase().indexOf(n.toLowerCase()) === -1; }); L.push(c.numero + '. ' + c.texto); if (f.length) L.push((f.length === 1 ? '   Trabajador: ' : '   Trabajadores: ') + f.join(', ') + '.'); });
      if (x.fs.length) { L.push((x.cs.length ? 'PD: e' : 'E') + (x.fs.length === 1 ? 'sta persona está en GDE y no viene en el Excel. ¿Sigue trabajando? Si terminó, ¿en qué fecha y con qué causal?' : 'stas personas están en GDE y no vienen en el Excel. ¿Siguen trabajando? Si terminaron, ¿en qué fecha y con qué causal?')); x.fs.forEach(function (f) { L.push('   - ' + f.nombre + (f.centro ? ' (' + f.centro + ')' : '')); }); }
      L.push('');
    });
    return L.concat(['Puedes responder con el número de cada pregunta.', '', 'Muchas gracias.', p_.yo.nombre || '']).join('\n');
  }
  function vEnviarP(ins) {
    var l = elegidasP(ins), va = l.filter(function (x) { return x.cs.length || x.fs.length; }), k = 'msj' + (ins ? 1 : 0), tot = va.reduce(function (n, x) { return n + x.cs.length + x.fs.length; }, 0);
    if (!l.length) return ins ? '' : U.card({ cuerpo: U.vacio({ icono: 'check', titulo: 'No hay preguntas por enviar', texto: 'Las que escriba el equipo se juntan aquí, en un solo mensaje.' }) });
    var op = function (z, on, et, s, u, clase) { return '<label class="mt-incl ' + (clase || '') + '"><input type="checkbox" class="js-mt-zr" data-z="' + U.esc(z) + '"' + (on ? ' checked' : '') + ' /><span><b>' + U.esc(et) + '</b>' + (u ? ' ' + U.badge('Urgente', 'critico', true) : '') + (s ? '<span class="sx2-tenue">' + U.esc(s) + '</span>' : '') + '</span></label>'; };
    var r = p_.lotes.filter(function (x) { return va[0] && x.lote_id === va[0].g.lote_id; })[0] || p_.lotes[0];
    return U.card({ titulo: ins ? 'Hay que insistir' : 'Revisa qué vas a preguntar', icono: ins ? 'campana' : 'lista', sub: cuantas(l.length, 'empresa', 'empresas'), cuerpo: l.map(function (x) {
      return '<section class="mt-grupo">' + op('va_' + x.g.empresa_id, x.si, x.g.empresa, quien(x.g.responsable_email) + (x.g.por_comparar && !ins ? ' · le faltan ' + cuantas(x.g.por_comparar, 'trabajador', 'trabajadores') + ' por comparar: puede tener más preguntas' : ''), false, 'mt-grupo__h') + (x.si ? '<div class="mt-grupo__l">' + x.todas.map(function (c) { return op('no_' + c.consulta_id, zv('no_' + c.consulta_id, '1') === '1', c.numero + '. ' + c.asunto, c.texto + (c.personas.length ? ' ' + nombres(c.personas, 6) + '.' : '') + (ins ? ' · ' + cuantas(c.esperando, 'día hábil', 'días hábiles') + ' sin respuesta' : ''), c.prioridad === 'URGENTE'); }).join('') + x.todasF.map(function (f) { return op('no_' + f.fuera_id, zv('no_' + f.fuera_id, '1') === '1', f.nombre, 'Está en GDE y no en el Excel' + (f.centro ? ' · ' + f.centro : '')); }).join('') + '</div>' : '') + '</section>';
    }).join('') }) + U.card({ titulo: 'El mensaje', icono: 'correo', cuerpo: '<div class="mt-lote">' + (tot ? '<p class="sx2-tenue">Léelo y corrígelo si hace falta. SIGSO no lo envía: cópialo en tu correo y después avisa aquí.</p>' + mensaje(k, textoPreg(va, ins), r && r.remitente_email, (ins ? 'Pendiente: ' : '') + 'Dudas del personal en GDE') + '<div class="dp-acciones">' + U.boton({ texto: 'Copiar el mensaje', icono: 'copiar', clase: 'js-mt-cop-z', datos: { z: k } }) + U.boton({ texto: ins ? 'Ya insistí' : 'Ya lo envié', icono: 'check', variante: 'primario', clase: 'js-mt-preg-ok', datos: { ins: ins ? '1' : '' } }) + '</div>' : '<p class="sx2-tenue">Marca al menos una pregunta.</p>') + '</div>' });
  }
  function vPreguntas() {
    var ne = p_.preguntas.reduce(function (n, x) { return n + x.por_enviar; }, 0), es = p_.preguntas.filter(function (x) { return x.esperando; }), nr = es.reduce(function (n, x) { return n + x.esperando; }, 0), tab = zv('tab', ne || !nr ? 'enviar' : 'espera');
    var h = '<div class="mt-nav">' + U.segmento([{ id: 'enviar', texto: 'Por enviar (' + ne + ')' }, { id: 'espera', texto: 'Esperando respuesta (' + nr + ')' }], tab, 'js-mt-ztab') + '</div>';
    if (tab === 'enviar') return h + vEnviarP(false);
    if (!es.length) return h + U.card({ cuerpo: U.vacio({ icono: 'reloj', titulo: 'No hay preguntas en espera', texto: 'Cuando envíes un mensaje, anota aquí lo que respondan.' }) });
    var caja = function (id, et, tx, cl, ph) { return '<li class="mt-paso"><span class="mt-paso__h"><b>' + U.esc(et) + '</b></span><div class="mt-paso__d"><p>' + U.esc(tx) + '</p><textarea class="sx2-input ' + cl + '" data-z="r_' + id + '" data-id="' + id + '" rows="2" maxlength="4000" placeholder="' + ph + '" aria-label="Respuesta a ' + U.esc(et) + '">' + U.esc(zv('r_' + id)) + '</textarea></div></li>'; };
    return h + U.card({ titulo: '¿Qué respondieron?', icono: 'comentario', cuerpo: '<div class="mt-lote"><p class="sx2-tenue">Copia cada respuesta debajo de su pregunta, tal como llegó. Lo que dejes en blanco sigue esperando.</p>' + es.map(function (g) {
      return '<section class="mt-grupo"><h3>' + U.esc(g.empresa) + ' <span class="sx2-tenue">' + U.esc(quien(g.responsable_email)) + '</span></h3><ul class="mt-pasos">' + g.consultas.filter(function (c) { return c.estado === 'ENVIADA'; }).map(function (c) { return caja(c.consulta_id, c.numero + '. ' + c.asunto, c.texto + (c.personas.length ? ' (' + nombres(c.personas) + ')' : ''), 'js-mt-pr', 'Copia aquí la respuesta'); }).join('') + g.fuera.filter(function (x) { return x.estado === 'INFORMADA'; }).map(function (x) { return caja(x.fuera_id, x.nombre, 'Está en GDE y no en el Excel. Complétalo solo cuando el caso esté resuelto.', 'js-mt-pf', 'En qué quedó'); }).join('') + '</ul></section>';
    }).join('') + '<div class="dp-acciones">' + U.boton({ texto: 'Guardar respuestas', icono: 'check', variante: 'primario', clase: 'js-mt-preg-resp mt-grande' }) + '</div></div>' }) + vEnviarP(true);
  }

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
    var tarj = es.map(function (e) {
      var ah = p_.tareas.ahora.filter(function (x) { return x.empresa_id === e.empresa_id; }), mia = (sup() ? p_.tareas.sup : p_.tareas.ahora).filter(function (x) { return x.empresa_id === e.empresa_id; })[0], sig = mia || ah[0], n = e.n, seg = [['ok', e.listas, 'listos'], ['primario', n.POR_HACER, 'por hacer en GDE'], ['alerta', n.ESPERANDO, 'esperando respuesta'], ['duda', n.POR_CONSULTAR + n.HECHO + n.CORRECTO - e.listas, 'con duda'], ['neutro', n.SIN_REVISAR, 'sin comparar']];
      return '<article class="mt-emp"><button type="button" class="mt-emp__cab js-mt-empresa" data-id="' + U.esc(e.empresa_id) + '"><b>' + U.esc(e.nombre) + '</b><span class="sx2-tenue">' + U.esc((sup() ? (e.responsable_email ? quien(e.responsable_email) : 'Sin asignar') + ' · ' : '') + (e.limite ? 'límite ' + f_(e.limite) : 'sin fecha límite')) + '</span></button><p class="mt-linea">' + U.badge(cat('estado_empresa', e.estado), TONO_E[e.estado]) + (e.atrasada ? U.badge('Atrasada', 'critico') : '') + (e.vencidos ? U.badge(cuantas(e.vencidos, 'contrato vencido', 'contratos vencidos'), 'critico', true) : '') + '</p>' +
        '<div class="mt-seg" role="img" aria-label="' + e.listas + ' de ' + e.total + ' trabajadores listos">' + seg.map(function (s) { return s[1] ? '<i class="sx2-tono-' + s[0] + '" style="flex-grow:' + s[1] + '"></i>' : ''; }).join('') + '</div><ul class="mt-ley">' + seg.map(function (s) { return s[1] ? '<li><i class="sx2-tono-' + s[0] + '"></i><b>' + s[1] + '</b> ' + s[2] + '</li>' : ''; }).join('') + '</ul>' +
        '<div class="mt-emp__sig">' + (sig ? '<span><span class="sx2-tenue">' + (mia ? 'Sigue' : 'Le toca a ' + U.esc(quien(e.responsable_email))) + '</span><b>' + U.esc(T_[sig.tipo][1]) + '</b></span>' + (mia ? U.boton({ texto: 'Continuar', sm: true, variante: 'primario', icono: 'derecha', clase: 'js-mt-foco', datos: { id: sig.id } }) : '') : '<span class="sx2-tenue">' + (e.estado === 'CERRADA' ? 'Terminada.' : !e.responsable_email ? (e.total ? 'Falta asignarla.' : 'Falta su archivo.') : 'Nada por hacer ahora: se espera una respuesta.') + '</span>') + '</div></article>';
    }).join('');
    return '<div class="mt-barra">' + (p_.empresas.length > 6 ? '<input type="search" class="sx2-input js-mt-buscar" data-k="emp" placeholder="Buscar empresa…" aria-label="Buscar empresa" value="' + U.esc(buscaEmp_) + '" />' : '') + '<div class="sx2-chips">' + chips + '</div>' +
      (sup() && p_.empresas.length ? U.boton({ texto: 'Descargar respaldo', icono: 'descargar', sm: true, clase: 'js-mt-exportar', datos: { id: '' } }) : '') + '</div>' + (tarj ? '<div class="mt-emps">' + tarj + '</div>' : U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: 'Ninguna empresa con ese filtro', texto: '' }) }));
  }
  function vEmpresa() {
    var e = emp_.empresa, cerrada = e.estado === 'CERRADA', acc = '';
    if (sup()) {
      acc += U.boton({ texto: 'Editar', icono: 'editar', clase: 'js-mt-emp-editar' }) + U.boton({ texto: 'Respaldo', icono: 'descargar', clase: 'js-mt-exportar', datos: { id: e.empresa_id } });
      if (cerrada) acc += U.boton({ texto: 'Reabrir', icono: 'reloj', clase: 'js-mt-emp-dec', datos: { accion: 'REABRIR' } });
      else if (e.total) acc += U.boton({ texto: 'Devolver', icono: 'izquierda', clase: 'js-mt-emp-dec', datos: { accion: 'DEVOLVER' } }) + U.boton({ texto: 'Cerrar empresa', icono: 'candado', variante: 'primario', clase: 'js-mt-emp-dec', datos: { accion: 'CERRAR' }, deshabilitado: e.estado !== 'POR_CERRAR' });
    }
    if (!cerrada && !e.total) acc += U.boton({ texto: 'Cargar planilla', icono: 'subir', variante: 'primario', clase: 'js-mt-planilla' });
    var sig = p_.tareas.ahora.filter(function (x) { return x.empresa_id === e.empresa_id; })[0]; if (sig && !cerrada && !sup()) acc = U.boton({ texto: 'Continuar: ' + T_[sig.tipo][1].charAt(0).toLowerCase() + T_[sig.tipo][1].slice(1), icono: 'derecha', variante: 'primario', clase: 'js-mt-foco', datos: { id: sig.id } });
    var h = '<button type="button" class="sx2-enlace js-mt-volver">' + U.ico('izquierda', 14) + (sup() ? 'Empresas' : 'Mis empresas') + '</button>' +
      cab(e.nombre, [e.rut || 'Sin RUT', e.responsable_email ? quien(e.responsable_email) : 'Sin asignar', e.limite ? 'límite ' + f_(e.limite) : ''].filter(Boolean).join(' · '), acc);
    var muestra = !e.falta.length && !cerrada ? (e.aprobadas < e.muestra ? 'La supervisión tiene que aprobar ' + cuantas(e.muestra - e.aprobadas, 'fila', 'filas') + ' de muestra.' : 'Solo falta que la supervisión la cierre.') : '';
    h += '<section class="mt-estado sx2-tono-' + TONO_E[e.estado] + '"><div>' + U.badge(cat('estado_empresa', e.estado), TONO_E[e.estado]) + (e.atrasada ? ' ' + U.badge('Atrasada', 'critico') : '') +
      '<b>' + e.listas + ' de ' + e.total + ' trabajadores listos</b></div>' + U.barra(e.pct, 'ok') +
      (cerrada ? '<p>Cerrada el ' + U.esc(hora_(e.cerrada_en)) + ' por ' + U.esc(quien(e.cerrada_por)) + '.</p>' : e.falta.length ? '<p>Para cerrarla falta:</p><ul>' + e.falta.map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' : '<p>' + muestra + '</p>') +
      (e.decision === 'DEVUELTA' && !cerrada ? '<div class="mt-nota mt-nota--critico"><b>Devuelta por la supervisión:</b> ' + U.esc(e.decision_obs) + (sup() ? '' : ' ' + U.boton({ texto: 'Ya lo corregí', sm: true, clase: 'js-mt-corregida' })) + '</div>' : '') +
      (e.nota ? '<p class="mt-nota">' + U.esc(e.nota) + '</p>' : '') + '</section>';
    h += '<div class="mt-nav">' + U.segmento([{ id: 'check', texto: 'Checklist (' + e.total + ')' }, { id: 'filas', texto: 'Detalle' }, { id: 'cruce', texto: 'Cruce' }, { id: 'consultas', texto: 'Consultas (' + emp_.consultas.length + ')' }, { id: 'fuera', texto: 'Fuera de planilla (' + emp_.fuera.length + ')' }, { id: 'historial', texto: 'Historial' }], tab_, 'js-mt-tab') + '</div>';
    return h + (tab_ === 'cruce' ? tCruce(cerrada) : tab_ === 'consultas' ? tConsultas(cerrada) : tab_ === 'fuera' ? tFuera(cerrada) : tab_ === 'historial' ? tHistorial() : tab_ === 'filas' ? tFilas(cerrada) : tCheck(cerrada));
  }
  // --- Checklist (25-12-2026) -----------------------------------------------------------------------------
  // Lo que antes se marcaba con colores en la planilla: una fila por persona y sus cuatro etapas. Todo sale de lo registrado.
  var COLOR = { DEVUELTO: 'critico', DUDA: 'duda', ESPERANDO: 'alerta', POR_HACER: 'primario', SIN_COMPARAR: 'neutro', POR_COMPROBAR: 'primario', LISTO: 'ok' };
  var ETAPA = {
    comparado: { CRUCE: ['check', 'Con el cruce', 'ok'], MANO: ['check', 'A mano', 'ok'], REVISAR: ['ojo', 'Revisar diferencia', 'primario'], PEND: ['', 'Falta comparar'] },
    duda: { ABIERTA: ['alerta', 'Con duda', 'duda'], ESPERA: ['reloj', 'Esperando respuesta', 'alerta'], RESPONDIDA: ['comentario', 'Llegó la respuesta', 'primario'], RESUELTA: ['check', 'Resuelta', 'ok'], NO: ['', 'Sin dudas'] },
    gde: { OK: ['check', 'Hecho', 'ok'], NA: ['check', 'No hacía falta', 'ok'], HACER: ['editar', 'Por hacer', 'primario'], PERMISO: ['candado', 'Espera permiso', 'alerta'], PARTE: ['reloj', 'Hecho en parte', 'primario'], '': ['', 'Falta decidir'] },
    comprobado: { CRUCE: ['check', 'Con el cruce', 'ok'], MANO: ['check', 'A mano', 'ok'], PEND: ['ojo', 'Falta otro cruce', 'primario'], DEVUELTA: ['equis', 'Devuelto', 'critico'], '': ['', 'Todavía no'] }
  };
  function etapa(k, v, mas) { var x = ETAPA[k][v] || ETAPA[k]['']; return '<span class="mt-et' + (x[2] ? ' sx2-tono-' + x[2] : ' mt-et--no') + '"><i>' + (x[0] ? U.ico(x[0], 13) : '') + '</i><span>' + U.esc(x[1]) + (mas ? '<small>' + U.esc(mas) + '</small>' : '') + '</span></span>'; }
  function cuadre() {
    var e = emp_.empresa, x = e.cruce, c = x && x.cuadre;
    if (!c) return e.total && e.estado !== 'CERRADA' ? '<p class="mt-nota">Los totales de GDE aparecen aquí cuando cargues el cruce.</p>' : '';
    var t = x.total_gde, ok = t && (t === c.gde || t === x.contratos), nuevas = emp_.filas.filter(function (f) { return !f.gde; }).length;
    return '<section class="mt-cuadre" aria-label="Cuadre de totales"><div class="mt-cifras mt-cifras--5">' + cifra(c.gde, c.gde === 1 ? 'persona en GDE' : 'personas en GDE') + cifra(c.planilla, 'en la planilla') + cifra(c.ambos, 'en los dos lados') + cifra(c.solo_planilla, 'solo en la planilla') + cifra(c.solo_gde, 'solo en GDE: ' + cuantas(c.solo_gde_activos, 'activa', 'activas') + ' y ' + cuantas(c.solo_gde_cerrados, 'terminada', 'terminadas')) + '</div>' +
      '<p class="mt-linea">' + (ok ? U.badge('Cuadra', 'ok') + '<span class="sx2-tenue">GDE muestra ' + t + ', igual que el listado.</span>' : t ? U.badge('No cuadra', 'critico') + '<span>GDE muestra ' + t + ' y el listado trae ' + cuantas(c.gde, 'persona', 'personas') + ' y ' + cuantas(x.contratos, 'contrato', 'contratos') + '. Descárgalo completo y cruza de nuevo.</span>' : U.badge('Sin confirmar', 'neutro') + '<span class="sx2-tenue">En el próximo cruce, anota el total que muestra GDE.</span>') + '<span class="sx2-tenue">Cruce del ' + U.esc(hora_(e.cruce_en)) + (nuevas ? '. ' + cuantas(nuevas, 'fila se agregó', 'filas se agregaron') + ' después' : '') + '.</span></p></section>';
  }
  /** La tarea que toca con esa persona, para partir desde su fila. */
  function tareaFila(f) {
    if (sup()) return p_.tareas.sup.filter(function (t) { return t.fila_id === f.fila_id || (t.consulta_id && f.consultas.some(function (c) { return c.consulta_id === t.consulta_id; })); })[0];
    return p_.tareas.ahora.filter(function (t) { return t.fila_id === f.fila_id; })[0] || (f.estado === 'SIN_REVISAR' ? tareaComparar(f) : null);
  }
  function tareaComparar(f) { var e = emp_.empresa; return { id: 'COMPARAR:' + f.fila_id, tipo: 'COMPARAR', fila_id: f.fila_id, empresa_id: e.empresa_id, empresa: e.nombre, responsable_email: e.responsable_email, n: e.n.SIN_REVISAR, cruzada: !!f.gde, titulo: f.nombre, detalle: '' }; }
  function tCheck(cerrada) {
    var todas = emp_.filas, q = busca_.toLowerCase(), VERBO = { COMPARAR: 'Comparar', DECIDIR: 'Decidir', HACER: 'Hacer en GDE', DEVUELTA: 'Corregir', RECHAZADA: 'Decidir', COMPLETAR: 'Completar', RESPONDER: 'Responder', AUTORIZAR: 'Autorizar' };
    if (!todas.length) return U.card({ cuerpo: U.vacio({ icono: 'tabla', titulo: 'Falta la planilla', texto: 'Cópiala desde Excel con los títulos y pégala en «Cargar planilla».' }) });
    var chips = [{ id: '', nombre: 'Todos' }].concat(p_.cat.semaforo).map(function (x) {
      var n = todas.filter(function (f) { return !x.id || f.etapas.color === x.id; }).length;
      return n || filtro_ === x.id ? U.chip({ texto: x.nombre, n: n, tono: COLOR[x.id], activo: filtro_ === x.id, clase: 'js-mt-ffila', datos: { id: x.id } }) : '';
    }).join('');
    var ver = todas.filter(function (f) { return (!filtro_ || f.etapas.color === filtro_) && (!q || (f.nombre + ' ' + f.planilla.rut + f.planilla.dv + ' ' + f.planilla.rut + '-' + f.planilla.dv + ' ' + f.planilla.cc).toLowerCase().indexOf(q) !== -1); });
    var td = function (et, h) { return '<td data-et="' + et + '">' + h + '</td>'; };
    var filas = ver.map(function (f) {
      var s = f.etapas, t = cerrada ? null : tareaFila(f), cs = emp_.consultas.filter(function (c) { return c.filas.indexOf(f.fila_id) !== -1 && c.estado !== 'ANULADA'; }), c = cs.filter(function (x) { return x.abierta; })[0] || cs[cs.length - 1];
      var tema = c && s.duda !== 'NO' ? (c.motivo && c.motivo !== 'OTRO' ? cat('dudas', c.motivo) : c.asunto) : '', ac = '';
      if (t && VERBO[t.tipo]) ac += U.boton({ texto: VERBO[t.tipo], sm: true, clase: t.tipo === 'COMPARAR' ? 'js-mt-comparar' : 'js-mt-foco', datos: { id: t.tipo === 'COMPARAR' ? f.fila_id : t.id } });
      if (!cerrada && !sup() && s.duda !== 'ABIERTA' && s.duda !== 'ESPERA') ac += U.boton({ texto: 'Tengo una duda', icono: 'comentario', sm: true, variante: 'fantasma', clase: 'js-mt-dudar', datos: { id: f.fila_id } });
      return '<tr class="mt-clic js-mt-fila" tabindex="0" data-id="' + U.esc(f.fila_id) + '"><td class="mt-persona"><b>' + U.esc(f.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(f.planilla.rut + '-' + f.planilla.dv + (f.planilla.cc ? ' · ' + f.planilla.cc : '')) + '</span></td>' +
        td('Estado', U.badge(cat('semaforo', s.color), COLOR[s.color]) + (f.prov.length ? '<span class="mt-falta">Provisorio: ' + U.esc(f.prov.map(function (x) { return cat('prov', x.k); }).join(', ')) + '</span>' : '')) + td('Comparado', etapa('comparado', s.comparado)) + td('Duda', etapa('duda', s.duda, tema)) + td('Hecho en GDE', etapa('gde', s.gde)) + td('Comprobado', etapa('comprobado', s.comprobado)) + '<td class="mt-acc">' + ac + '</td></tr>';
    }).join('');
    return cuadre() + '<div class="mt-barra"><input type="search" class="sx2-input js-mt-buscar" data-k="fila" placeholder="Buscar por nombre, RUT o centro…" aria-label="Buscar trabajador" value="' + U.esc(busca_) + '" /><div class="sx2-chips">' + chips + '</div></div>' +
      U.card({ sinRelleno: true, cuerpo: tabla(['Trabajador', 'Estado', 'Comparado', 'Duda', 'Hecho en GDE', 'Comprobado', ''], filas, 'Nadie con ese filtro.').replace('mt-tabla', 'mt-tabla mt-check') });
  }

  // --- Dudas: motivos listos y respuestas que ya se dieron -----------------------------------------------------
  function motivoDe(f, est) {
    var g = f.gde, d = g ? g.dif.map(function (x) { return x.id; }) : [], es = est || f.est_gde, tiene = function (l) { return l.some(function (x) { return d.indexOf(x) !== -1; }); };
    if (g && (g.por === 'NOMBRE' || g.doble) || tiene(['rut', 'nombre'])) return 'DOBLE';
    if (es === 'POSTERGADO' || es === 'TRASLADO_PENDIENTE') return 'FIRMA';
    if (es === 'FALTA_CONTRATO' || es === 'OTRO_CONTRATO' || (g && g.otro_vigente)) return 'CONTRATO';
    if (es === 'NO_ESTA') return f.planilla.car ? 'DATOS' : 'CARGO';
    if (es === 'ACTIVO' && /sin ingreso/i.test(f.planilla.fq || '')) return 'SIN_INGRESO';
    if (tiene(['centro'])) return 'CENTRO';
    if (tiene(['cargo'])) return 'CARGO';
    return tiene(['fecha', 'finiquito', 'causal', 'plazo', 'estado']) || (f.plazo && f.plazo.tipo === 'VENCIDO') ? 'FECHA' : '';
  }
  function textoDuda(m, f) {
    var p = f.planilla, c = (f.gde && f.gde.gde) || {}, n = f.nombre, q = function (x, no) { return x ? '«' + x + '»' : no; };
    if (m === 'CENTRO') return n + ' figura en la planilla en el centro ' + q(p.cc, 'sin nombre') + (c.cc && c.cc !== p.cc ? ' y en GDE en ' + q(c.cc) + '. ¿Es la misma obra o hay que cambiarla?' : '. ¿Es el centro correcto?');
    if (m === 'CARGO') return p.car ? 'El cargo de ' + n + ' en la planilla es ' + q(p.car) + (c.car && c.car !== p.car ? ' y en GDE ' + q(c.car) : '') + '. ¿Cuál usamos en GDE?' : 'La planilla no trae el cargo de ' + n + '. ¿Cuál es?';
    if (m === 'CONTRATO') return n + ' tiene en GDE un contrato anterior sin finiquitar. La planilla trae uno del ' + (f_(p.con) || 'sin fecha') + '. ¿Se finiquita el anterior? ¿Con qué fecha y causal?';
    if (m === 'DOBLE') return n + ' aparece en GDE con el RUT repetido, con otro RUT o con más de una ficha. ¿Cuál es la ficha correcta?';
    if (m === 'FECHA') return 'La fecha o la causal de término de ' + n + ' no calza con su contrato' + (f_(p.con) ? ' del ' + f_(p.con) : '') + (/^\d{4}/.test(p.fq || '') ? '. La planilla dice que terminó el ' + f_(p.fq) + (p.cau ? ' por ' + p.cau : '') : '') + '. ¿Cuál es la correcta?';
    if (m === 'SIN_INGRESO') return 'La planilla dice «Sin ingreso» para ' + n + ' y en GDE está activa. ¿Confirman que no ingresó?';
    if (m === 'FIRMA') return n + ' figura en GDE como ' + q(c.est || f.est_gde ? cat('est_gde', c.est || f.est_gde) : '', 'postergada') + '. ¿Completamos la firma o la dejamos así?';
    if (m === 'DATOS') return 'Para ingresar a ' + n + ' faltan datos. ¿Nos pueden enviar su AFP, su sistema de salud y su cuenta bancaria?';
    return '';
  }
  function yaRespondido(l, m) {
    var r = (l || []).filter(function (x) { return x.motivo === m; }).slice(0, 4);
    return r.length ? '<section class="mt-ya"><h3>Esto ya se respondió</h3>' + r.map(function (x) {
      return '<div class="mt-nota mt-nota--ok"><p class="mt-texto">' + U.esc(x.respuesta) + '</p><p class="mt-linea"><span class="sx2-tenue">' + U.esc((x.interna ? 'Supervisión' : 'La empresa') + (x.empresa && x.interna ? ' · ' + x.empresa : '') + ' · ' + f_(x.respondida_en)) + '</span>' + (x.regla ? U.badge('Regla', 'primario', true) : '') + U.boton({ texto: 'Me sirve', sm: true, icono: 'check', clase: 'js-mt-usar', datos: { id: x.consulta_id } }) + '</p></div>';
    }).join('') + '</section>' : '';
  }
  var duda_ = null;
  function fDuda(f) {
    var m = motivoDe(f), int = function (k) { return !!(p_.cat.dudas.filter(function (x) { return x.id === k; })[0] || {}).interna; };
    duda_ = f;
    U.formulario({ titulo: 'Tengo una duda', subtitulo: U.esc(f.nombre), campos: U.campo('¿Sobre qué?', '<select class="sx2-input js-mt-motivo" name="motivo">' + ops(p_.cat.dudas, m, 'Elige…') + '</select>') + '<div class="js-mt-ya"></div>' +
      U.campo('¿Quién la resuelve?', '<select class="sx2-input js-mt-quien" name="quien"><option value="EMPRESA">Administración, en el próximo correo</option><option value="SUP">La supervisión</option></select>') + U.campo('Pregunta', area('texto', '', 5, 'Cuenta qué viste en GDE y qué te hace dudar.')),
      boton: 'Guardar la duda', aviso: 'Duda guardada. La fila queda en «Con duda» hasta que haya respuesta.',
      preparar: function (v) { if (!v.motivo) return 'Elige sobre qué es la duda.'; if (!String(v.texto || '').trim()) return 'Escribe la pregunta.'; return { fila_id: f.fila_id, version: f.version, motivo: v.motivo, asunto: v.motivo === 'OTRO' ? 'Duda: ' + f.nombre : cat('dudas', v.motivo), texto: v.texto, interna: v.quien === 'SUP' }; },
      enviar: function (o) { return api('preguntarMigTrabFila', o); }, listo: function () { duda_ = null; trasForm(); },
      alMontar: function (form) {
        var s = form.querySelector('.js-mt-motivo'), t = form.querySelector('[name=texto]'), puesto = '';
        function ajustar() { form.querySelector('.js-mt-ya').innerHTML = yaRespondido(emp_ && emp_.respuestas, s.value); if (!t.value.trim() || t.value === puesto) { puesto = textoDuda(s.value, f); t.value = puesto; } if (s.value) form.querySelector('.js-mt-quien').value = int(s.value) ? 'SUP' : 'EMPRESA'; }
        s.addEventListener('change', ajustar); ajustar();
      } });
  }
  function usarRespuesta(b, id) {
    if (foco_ && raiz_.contains(b)) { guardarNombres(); return guardarDecision(b, id); }
    var f = duda_, m = document.querySelector('.sx2-drawer .js-mt-motivo').value; b.disabled = true;
    return api('preguntarMigTrabFila', { fila_id: f.fila_id, version: f.version, motivo: m, asunto: cat('dudas', m), texto: textoDuda(m, f), usar: id }).then(function (r) {
      b.disabled = false; if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo guardar.', 'error');
      cerrarDrawer(); duda_ = null; aviso('Respuesta aplicada a esta persona. Ahora decide qué hacer.'); return cargar().then(function () { var t = tareaDe('DECIDIR:' + f.fila_id); if (t) abrirFoco(t); });
    });
  }
  function notaProv(f) { return f.prov.length ? '<div class="mt-nota mt-nota--alerta"><b>En GDE hay un dato provisorio:</b> ' + U.esc(f.prov.map(function (x) { return cat('prov', x.k) + ' «' + x.v + '»'; }).join(', ')) + '. Cámbialo apenas llegue el real.</div>' : ''; }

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
  function tCruce(cerrada) {
    var e = emp_.empresa, x = e.cruce, bt = cerrada || !e.total ? '' : U.boton({ texto: x ? 'Cruzar de nuevo' : 'Cruzar con GDE', icono: 'subir', sm: true, clase: 'js-mt-cruzar' });
    if (!x) return U.card({ cuerpo: U.vacio({ icono: 'tabla', titulo: 'Todavía no se cruza con GDE', texto: e.total ? 'Carga el listado de personal que se baja de GDE.' : 'Primero carga la planilla.' }) + (bt ? '<div class="mt-centro">' + bt + '</div>' : '') });
    var fs = emp_.filas.filter(function (f) { return f.gde; }), sin = emp_.filas.length - fs.length, O = { DIFIERE: 0, NO_ESTA: 1, FALTA_CONTRATO: 1, COINCIDE: 2 }, cen = {};
    fs.forEach(function (f) { var c = f.gde.dif.filter(function (y) { return y.id === 'centro'; })[0]; if (c && f.gde.por === 'RUT' && !f.gde.dif.some(function (y) { return y.id === 'fecha'; })) { var k = c.excel + '|' + c.gde; cen[k] = cen[k] || { e: c.excel, g: c.gde, n: 0 }; cen[k].n += 1; } });
    var cs = Object.keys(cen).map(function (k) { return cen[k]; }), n = function (r) { return fs.filter(function (f) { return r.indexOf(f.gde.r) !== -1; }).length; }, act = emp_.fuera.filter(function (y) { return y.gde; });
    return '<div class="mt-barra"><span class="mt-crece">Cruce del <b>' + U.esc(hora_(e.cruce_en)) + '</b> por ' + U.esc(quien(e.cruce_por)) + (sin ? ' · ' + cuantas(sin, 'fila se agregó', 'filas se agregaron') + ' después' : '') + '</span>' + bt + '</div>' +
      '<div class="mt-cifras">' + cifra(n(['COINCIDE']), 'coinciden') + cifra(n(['DIFIERE']), 'con datos distintos') + cifra(n(['NO_ESTA', 'FALTA_CONTRATO']), 'no están o les falta el contrato') + cifra(act.length, 'activos fuera de la planilla') + '</div>' +
      (cs.length || e.obras.length ? U.card({ titulo: '¿Es la misma obra con otro nombre?', icono: 'empresa', sinRelleno: true, cuerpo: tabla(['Planilla', 'GDE', 'Trabajadores', ''], cs.map(function (c) { return '<tr><td>' + U.esc(c.e) + '</td><td>' + U.esc(c.g || 'Vacío') + '</td><td>' + c.n + '</td><td>' + (sup() && !cerrada && c.g ? U.boton({ texto: 'Es la misma obra', sm: true, clase: 'js-mt-obra', datos: { excel: c.e, gde: c.g } }) : '<span class="sx2-tenue">Lo decide la supervisión</span>') + '</td></tr>'; }).join('') +
        e.obras.map(function (o) { return '<tr><td>' + U.esc(o[0]) + '</td><td>' + U.esc(o[1]) + '</td><td>' + U.badge('Misma obra', 'ok', true) + '</td><td>' + (sup() && !cerrada ? U.boton({ texto: 'Deshacer', sm: true, variante: 'fantasma', clase: 'js-mt-obra', datos: { excel: o[0], gde: o[1], quitar: '1' } }) : '') + '</td></tr>'; }).join('')) }) : '') +
      U.card({ sinRelleno: true, cuerpo: tabla(['Trabajador', 'Resultado', 'Qué es distinto', 'Estado'], fs.slice().sort(function (a, b) { return O[a.gde.r] - O[b.gde.r] || a.orden - b.orden; }).map(function (f) {
        return '<tr class="mt-clic js-mt-fila" tabindex="0" data-id="' + U.esc(f.fila_id) + '"><td class="mt-persona"><b>' + U.esc(f.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(f.planilla.rut + '-' + f.planilla.dv) + '</span></td><td>' + resBadge(f.gde) + '</td><td class="mt-largo">' + (f.gde.dif.length ? f.gde.dif.map(function (y) { return '<span class="mt-d">' + U.esc(DIF[y.id] || y.id) + ': planilla «' + U.esc(f_(y.excel) || 'vacío') + '», GDE «' + U.esc(f_(y.gde) || 'vacío') + '»</span>'; }).join('') : f.gde.sug.salida === 'NADA' ? '<span class="sx2-tenue">—</span>' : U.esc(f.gde.sug.regla)) + '</td><td>' + U.badge(cat('estados', f.estado), TONO[f.estado]) + (f.gde.por_comprobar ? '<span class="mt-avisos">' + U.badge('Por comprobar', 'info', true) + '</span>' : '') + (f.decision === 'DEVUELTA' ? '<span class="mt-avisos">' + U.badge('Devuelta', 'critico', true) + '</span>' : '') + '</td></tr>';
      }).join('') + act.map(function (y) { return '<tr><td class="mt-persona"><b>' + U.esc(y.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(y.rut) + '</span></td><td>' + U.badge('No viene en la planilla', 'alerta') + '</td><td class="mt-largo">' + U.esc(y.est_gde + ' en GDE' + (y.gde.con ? ' desde el ' + f_(y.gde.con) : '') + (y.centro ? ', ' + y.centro : '')) + '</td><td>' + U.badge(cat('fuera', y.estado), y.estado === 'RESUELTA' ? 'ok' : y.estado === 'INFORMADA' ? 'info' : 'alerta') + '</td></tr>'; }).join('')) }) +
      (x.sobran_cerrados ? '<p class="sx2-tenue">Además hay ' + cuantas(x.sobran_cerrados, 'persona terminada en GDE que no viene', 'personas terminadas en GDE que no vienen') + ' en la planilla. No hay que hacer nada.</p>' : '');
  }
  var DIF = { rut: 'RUT', nombre: 'Nombre', estado: 'Estado', fecha: 'Fecha de contrato', centro: 'Centro', finiquito: 'Finiquito', causal: 'Causal', plazo: 'Fin de plazo', cargo: 'Cargo', sueldo: 'Sueldo' };
  function tConsultas(cerrada) {
    var nom = {}; emp_.filas.forEach(function (f) { nom[f.fila_id] = f.nombre; });
    return (cerrada ? '' : '<div class="mt-barra"><span class="sx2-tenue mt-crece">Una pregunta por tema, con todas las personas juntas. La supervisión las manda a Administración en un solo correo.</span>' + U.boton({ texto: 'Nueva consulta', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-mt-cons-nueva' }) + '</div>') +
      (emp_.consultas.length ? emp_.consultas.map(function (c, i) {
        var b = [], bt = function (t, a, v) { return U.boton({ texto: t, sm: true, variante: v, clase: 'js-mt-cons', datos: { id: c.consulta_id, accion: a } }); };
        if (!cerrada) {
          var su = sup();
          if (c.estado === 'POR_ENVIAR') b = [su ? bt('Copiar texto', 'COPIAR') : '', U.boton({ texto: 'Editar', sm: true, variante: 'fantasma', clase: 'js-mt-cons-editar', datos: { id: c.consulta_id } }), su && !c.interna ? bt('Ya la envié', 'ENVIAR') : '', su && c.interna ? bt('Responder', 'RESPONDER', 'primario') : ''];
          if (c.estado === 'ENVIADA' && su) b = [bt('Copiar texto', 'COPIAR'), bt('Insistí hoy', 'INSISTIR'), bt('Registrar respuesta', 'RESPONDER', 'primario')];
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
    var A = { RECIBIDA: 'Recepción', ASIGNADA: 'Asignada', CRUCE: 'Cruce con GDE', EMPRESA: 'Datos de la empresa', PLANILLA: 'Planilla', FILA: 'Ficha', AUTORIZADA: 'Autorizada', RECHAZADA: 'No autorizada', APROBADA: 'Aprobada', DEVUELTA: 'Devuelta', QUITADA: 'Fila quitada', CONSULTA: 'Consulta', FUERA: 'Fuera de planilla', CERRADA: 'Empresa cerrada', EMPRESA_DEVUELTA: 'Empresa devuelta', REABIERTA: 'Empresa reabierta', CORREGIDA: 'Corregida', RESPALDO: 'Respaldo descargado', CARGA: 'Carga inicial' };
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
    return comoFunciona() + U.card({ titulo: 'Palabras que vas a ver', icono: 'libro', cuerpo: '<dl class="mt-guia">' + [['Planilla', 'El Excel que mandó la empresa. Es la versión con la que se compara.'], ['Ficha', 'La página de una persona en GDE.'], ['Finiquitar', 'Registrar en GDE que el contrato terminó, con fecha y causal. No se puede deshacer y pide permiso.'], ['Sin ingreso', 'La persona nunca empezó a trabajar.'], ['Centro de costo', 'La obra u oficina donde trabaja.'], ['Causal', 'El artículo por el que terminó el contrato, por ejemplo 159-1, mutuo acuerdo.'], ['Fuera de planilla', 'Está en GDE, pero la empresa no la mandó en el Excel.']].map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join('') + '</dl>' }) + U.card({ titulo: 'Lo más importante', icono: 'escudo', cuerpo: '<ul class="mt-reglas"><li><b>Buscar siempre dos veces:</b> por RUT y por nombre.</li><li><b>No crear una ficha si la persona ya existe,</b> aunque figure finiquitada o en otro centro.</li><li><b>No inventar.</b> AFP, salud, sueldo, cargo y fechas de contrato se preguntan.</li>' +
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
    if (est === 'NO_ESTA') r.push(sin ? 'La planilla dice «Sin ingreso» y no está en GDE: anótalo así.' : fq ? 'No está y la planilla dice que terminó: ' + GUIA[4][1] : 'No está: si tienes sueldo y cargo, ingrésala. Si faltan AFP o salud, usa el dato provisorio y márcalo.');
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
        p_.cat.chk.filter(function (c) { return c.id !== 'SIN_VER' || f.chk[d.id] === 'SIN_VER'; }).map(function (c) { return '<label class="mt-op mt-op--' + c.id + '"><input type="radio" name="chk_' + d.id + '" value="' + c.id + '"' + (f.chk[d.id] === c.id ? ' checked' : '') + ' /><span>' + U.esc(c.nombre) + '</span></label>'; }).join('') + '</span></fieldset>';
    }).join('');
    var ges = p_.cat.gestiones.map(function (g) { return '<label class="dp-jef"><input type="checkbox" class="js-mt-ges" value="' + g.id + '"' + (f.gestiones.indexOf(g.id) !== -1 ? ' checked' : '') + ' /><span><b>' + U.esc(g.nombre) + '</b>' + (g.autoriza ? '<span class="sx2-tenue">Pide autorización</span>' : '') + '</span></label>'; }).join('');
    var pl = p_.cat.campos.map(function (c) { var fe = c.id === 'con' || c.id === 'fin' || c.id === 'fq'; return U.campo(c.nombre, entrada('p_' + c.id, fe ? f_(p[c.id]) : p[c.id], 'maxlength="160"' + (fe ? ' placeholder="dd-mm-aaaa"' : ''))); }).join('');
    var caja = f.prov.length ? notaProv(f) + (cerrada ? '' : '<label class="mt-incl"><input type="checkbox" class="js-mt-provok" /><span><b>Ya está el dato real en GDE</b></span></label>') : '';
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
        '<details class="mt-det"><summary>Corregir un dato de la planilla</summary><p class="sx2-tenue">Solo si Administración confirmó un cambio. Queda en el historial.</p><div class="mt-tres">' + pl + '</div></details></fieldset>',
      boton: cerrada ? 'Cerrar' : 'Guardar',
      aviso: function (r) { var x = r.data || {}; return x.aut === 'PEDIDA' ? 'Guardado. La supervisión recibió el pedido de autorización.' : x.falta && x.falta.length ? 'Guardado. Falta: ' + x.falta.join(', ') + '.' : 'Guardado.'; },
      preparar: function (v, form) {
        var o = { fila_id: f.fila_id, version: f.version, est_gde: v.est_gde, chk: {}, hallazgo: v.hallazgo, hacer: v.hacer, prioridad: v.prioridad, quien: v.quien, estado: v.estado, hecho: v.hecho, gestion_en: v.gestion_en, planilla: {} };
        p_.cat.datos.forEach(function (x) { if (v['chk_' + x.id]) o.chk[x.id] = v['chk_' + x.id]; });
        if (form.querySelector('.js-mt-provok:checked')) o.prov = [];
        o.gestiones = [].slice.call(form.querySelectorAll('.js-mt-ges:checked')).map(function (x) { return x.value; });
        p_.cat.campos.forEach(function (c) { var y = v['p_' + c.id], antes = c.id === 'con' || c.id === 'fin' || c.id === 'fq' ? f_(p[c.id]) : (p[c.id] || ''); if (y !== undefined && y !== String(antes)) o.planilla[c.id] = y; });
        return o;
      },
      enviar: function (o) { return cerrada ? Promise.resolve({ ok: true }) : api('guardarMigTrabFila', o); },
      listo: function () { trasForm(); },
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
      listo: function () { trasForm(); }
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
        '<div class="sx2-form__fila">' + U.campo('Asignada', '<input class="sx2-input" type="date" name="asignada" value="' + U.esc(e.asignada) + '" />') + U.campo('Fecha límite', '<input class="sx2-input" type="date" name="limite" value="' + U.esc(e.limite) + '" />') + '</div>' + U.campo('Filas que trae la planilla', entrada('filas_planilla', e.filas_planilla, 'inputmode="numeric" maxlength="4"')) + U.campo('Contacto en la empresa', entrada('contacto_nombre', e.contacto_nombre, 'maxlength="120"')) + U.campo('Correo del contacto', entrada('contacto_email', e.contacto_email, 'type="email"'), 'A este correo se envían las preguntas.') + U.campo('Nota', area('nota', e.nota, 3)),
      aviso: 'Guardado.', enviar: function (v) { v.empresa_id = e.empresa_id; return api('guardarMigTrabEmpresa', v); }, listo: function () { trasForm(); } });
  }
  function fTexto(o) { U.formulario({ titulo: o.titulo, campos: (o.intro ? '<p class="mt-nota">' + U.esc(o.intro) + '</p>' : '') + U.campo(o.campo, area('t', o.valor, 5, o.ph)), boton: o.boton, aviso: o.aviso, enviar: function (v) { return o.enviar(v.t); }, listo: function () { trasForm(); } }); }
  function decidirEmpresa(accion) {
    var id = emp_.empresa.empresa_id;
    if (accion === 'CERRAR') return U.confirmar({ titulo: '¿Cerrar ' + emp_.empresa.nombre + '?', texto: 'Queda solo para consulta y se marca «Trabajadores» en Migración GDE. Se puede reabrir.', boton: 'Cerrar empresa' }).then(function (si) { if (si) hacer('decidirMigTrabEmpresa', { empresa_id: id, accion: accion }, 'Empresa cerrada.'); });
    fTexto({ titulo: accion === 'DEVOLVER' ? 'Devolver la empresa' : 'Reabrir la empresa', campo: accion === 'DEVOLVER' ? '¿Qué hay que corregir?' : '¿Por qué se reabre?', boton: accion === 'DEVOLVER' ? 'Devolver' : 'Reabrir', aviso: 'Listo.', enviar: function (t) { return api('decidirMigTrabEmpresa', { empresa_id: id, accion: accion, observacion: t }); } });
  }
  function fConsulta(c) {
    c = c || { asunto: '', texto: '', prioridad: 'MEDIA', filas: [] };
    U.formulario({ titulo: c.consulta_id ? 'Editar ' + num(c.numero) : 'Nueva consulta', ancho: true,
      campos: U.campo('Asunto', entrada('asunto', c.asunto, 'maxlength="160" placeholder="AFP y salud para ingresar"')) + U.campo('Pregunta para Administración', '<textarea class="sx2-input" name="texto" rows="5" maxlength="4000">' + U.esc(c.texto) + '</textarea>') + U.campo('Motivo', '<select class="sx2-input" name="motivo">' + ops(p_.cat.dudas, c.motivo, 'Sin motivo') + '</select>', 'Con motivo, la respuesta se sugiere en casos iguales de esta empresa.') + U.campo('Prioridad', '<select class="sx2-input" name="prioridad">' + ops(p_.cat.prioridades, c.prioridad) + '</select>') +
        '<span class="sx2-campo__et">¿Sobre quiénes?</span><div class="mt-elegir">' + emp_.filas.map(function (f) { return '<label><input type="checkbox" class="js-mt-cf" value="' + U.esc(f.fila_id) + '"' + (c.filas.indexOf(f.fila_id) !== -1 ? ' checked' : '') + ' /> ' + U.esc(f.nombre) + ' <span class="sx2-tenue">' + U.esc(cat('estados', f.estado)) + '</span></label>'; }).join('') + '</div>',
      aviso: 'Consulta guardada.', preparar: function (v, form) { v.filas = [].slice.call(form.querySelectorAll('.js-mt-cf:checked')).map(function (x) { return x.value; }); if (c.consulta_id) v.consulta_id = c.consulta_id; else v.empresa_id = emp_.empresa.empresa_id; return v; },
      enviar: function (v) { return api('guardarMigTrabConsulta', v); }, listo: function () { trasForm(); } });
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
    var estF = ['ACTIVO', 'POSTERGADO', 'TRASLADO_PENDIENTE', 'FINIQUITADO', 'SIN_INGRESO'].map(function (k) { return cat('est_gde', k); }); if (x.est_gde && estF.indexOf(x.est_gde) === -1) estF.unshift(x.est_gde);
    U.formulario({ titulo: n ? 'Persona fuera de planilla' : x.nombre,
      campos: U.campo('Nombre', entrada('nombre', x.nombre, 'maxlength="160"')) + U.campo('RUT', entrada('rut', x.rut, 'maxlength="14"')) + U.campo('Centro de costo en GDE', entrada('centro', x.centro, 'maxlength="160"')) + U.campo('Estado en GDE', '<select class="sx2-input" name="est_gde">' + estF.map(function (y) { return '<option' + (y === x.est_gde ? ' selected' : '') + '>' + U.esc(y) + '</option>'; }).join('') + '</select>') + '<label class="mt-incl"><input type="checkbox" name="aunque" value="1" /><span><b>Así figura en GDE</b><span class="sx2-tenue">Para anotar un RUT no válido o una segunda ficha con el mismo RUT.</span></span></label>' + U.campo('Observación', area('observacion', x.observacion, 2)) +
        (n ? '' : U.campo('Estado', '<select class="sx2-input" name="estado">' + ops(p_.cat.fuera, x.estado) + '</select>') + U.campo('En qué quedó', area('resultado', x.resultado, 2)) + '<p><button type="button" class="pf-eliminar js-mt-fuera-quitar" data-id="' + U.esc(x.fuera_id) + '">Quitar de la lista</button></p>'),
      aviso: 'Guardado.', enviar: function (v) { if (n) v.empresa_id = emp_.empresa.empresa_id; else v.fuera_id = x.fuera_id; return api('guardarMigTrabFuera', v); }, listo: function () { trasForm(); } });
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
      listo: function () { trasForm(); } });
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
    if (es('js-mt-copiar')) return copiar(at('v'));
    if (es('js-mt-usar')) return usarRespuesta(b, at('id'));
    if (es('js-mt-dudar')) return fDuda(filaDe(at('id')));
    if (es('js-mt-comparar')) return abrirFoco(tareaComparar(filaDe(at('id'))));
    if (es('js-mt-foco')) { emp_ = null; return abrirFoco(tareaDe(at('id'))); }
    if (es('js-mt-fase')) { fase_ = at('id'); return pintar(); }
    if (es('js-mt-vertodo')) { verTodo_ = true; return pintar(); }
    if (es('js-mt-vercomo')) { verComo_ = at('email'); fase_ = ''; pintar(); return window.scrollTo(0, 0); }
    if (es('js-mt-entendido')) { try { localStorage.setItem(llaveVisto(), '1'); } catch (e) { /* sin guardar */ } return pintar(); }
    if (foco_ && raiz_.contains(t)) { var r = clicFoco(es, at, t); if (r !== false) return r; }
    if (es('js-mt-vista')) { vista_ = at('id'); return pintar(); }
    if (es('js-mt-tab')) { tab_ = at('id'); filtro_ = ''; return pintar(); }
    if (es('js-mt-volver')) { emp_ = null; vista_ = 'empresas'; pintar(); return cargar(); }
    if (es('js-mt-ir')) { foco_ = null; return abrirEmpresa(at('emp'), at('tab'), at('fila')); }
    if (es('js-mt-empresa')) return abrirEmpresa(at('id'));
    if (es('js-mt-fila')) return fFila(filaDe(at('id')));
    if (es('js-mt-femp')) { filtroEmp_ = at('id'); return pintar(); }
    if (es('js-mt-ffila')) { filtro_ = at('id'); return pintar(); }
    if (raiz_.contains(t) && es('sx2-kpi--clic')) { ev.stopImmediatePropagation(); filtroEmp_ = at('filtro').slice(4); vista_ = 'empresas'; return pintar(); }
    if (es('js-mt-repartir')) return fRepartir();
    if (es('js-mt-lote-nuevo')) { var ul = p_.lotes[0] || {}; lote_ = { recibido: p_.hoy, remitente: ul.remitente || '', remitente_email: ul.remitente_email || '', asunto: '', nota: '', items: [] }; pintar(); return window.scrollTo(0, 0); }
    if (es('js-mt-lote-salir')) { lote_ = null; vista_ = 'recepcion'; pintar(); return window.scrollTo(0, 0); }
    if (es('js-mt-lote-sin')) { lote_.items.push({ nombre: '', archivo: '', texto: '', modo: '' }); lote_.previa = null; pintar(); var ns = raiz_.querySelectorAll('.js-mt-li-nom'); return ns.length && ns[ns.length - 1].focus(); }
    if (es('js-mt-li-quitar')) { lote_.items.splice(Number(at('i')), 1); lote_.previa = null; return revisarLote(true); }
    if (es('js-mt-li-usar')) { lote_.items[Number(at('i'))].nombre = at('v'); return revisarLote(true); }
    if (es('js-mt-lote-ok')) return lote_.previa ? guardarLote(b) : revisarLote();
    if (es('js-mt-lote-pedido')) return hacer('moverMigTrabLote', { lote_id: at('id'), accion: 'PEDIDO' }, 'Anotado. Si en 2 días hábiles sigue faltando, SIGSO te avisa.').then(function () { delete z_['falta_' + at('id')]; });
    if (es('js-mt-lote-res')) return hacer('moverMigTrabLote', { lote_id: at('lote'), empresa_id: at('id'), accion: 'RESUELTO' }, 'Listo: ya no se avisa.');
    if (es('js-mt-lote-quitar')) return hacer('moverMigTrabLote', { lote_id: at('lote'), empresa_id: at('id'), accion: 'QUITAR' }, 'Quitada del correo.');
    if (es('js-mt-cop-z')) return copiar(raiz_.querySelector('[data-z="' + at('z') + '"]').value, 'Mensaje copiado. Pégalo en tu correo.');
    if (es('js-mt-sugerir')) { b.disabled = true; return api('asignarMigTrab', { sugerir: true }).then(function (r) { if (!r || !r.ok) { pintar(); return aviso((r && r.message) || 'No se pudo.', 'error'); } r.data.plan.forEach(function (x) { z_['asig_' + x.empresa_id] = x.responsable_email; }); pintar(); }); }
    if (es('js-mt-asignar')) { var as = sinAsignar().filter(function (e) { return zv('asig_' + e.empresa_id); }).map(function (e) { return { empresa_id: e.empresa_id, responsable_email: zv('asig_' + e.empresa_id) }; }); b.disabled = true; return api('asignarMigTrab', { asignaciones: as, dias_limite: zv('dias', p_.cat.dias_limite) }).then(function (r) { if (!r || !r.ok) { b.disabled = false; return aviso((r && r.message) || 'No se pudo asignar.', 'error'); } aviso(cuantas(r.data.asignadas, 'empresa asignada', 'empresas asignadas') + ', con plazo hasta el ' + f_(r.data.limite) + '.'); return cargar(); }); }
    if (es('js-mt-ztab')) { z_.tab = at('id'); return pintar(); }
    if (es('js-mt-preg-ok')) { var pe = elegidasP(at('ins') === '1'), da = { accion: at('ins') === '1' ? 'INSISTIR' : 'ENVIAR', consultas: [], fuera: [] }; pe.forEach(function (g) { g.cs.forEach(function (c) { da.consultas.push(c.consulta_id); }); g.fs.forEach(function (c) { da.fuera.push(c.fuera_id); }); }); b.disabled = true; return hacer('enviarMigTrabPreguntas', da, 'Anotado. Cuando contesten, copia las respuestas en «Esperando respuesta».').then(function (r) { if (r && r.ok) { delete z_.msj0; delete z_.msj1; } else pintar(); }); }
    if (es('js-mt-preg-resp')) { var jt = function (c) { return [].map.call(raiz_.querySelectorAll('.' + c), function (i) { return { id: i.getAttribute('data-id'), texto: i.value }; }); }; b.disabled = true; return api('responderMigTrabPreguntas', { respuestas: jt('js-mt-pr'), fuera: jt('js-mt-pf') }).then(function (r) { b.disabled = false; if (!r || !r.ok) return aviso((r && r.message) || 'No se pudo guardar.', 'error'); Object.keys(z_).forEach(function (k) { if (k.indexOf('r_') === 0) delete z_[k]; }); aviso(cuantas(r.data.respuestas + r.data.fuera, 'respuesta guardada', 'respuestas guardadas') + (r.data.movidas ? '. ' + cuantas(r.data.movidas, 'trabajador ya se puede resolver.', 'trabajadores ya se pueden resolver.') : '.')); return cargar(); }); }
    if (es('js-mt-importar')) return fImportar();
    if (es('js-mt-exportar')) return exportar(at('id'));
    if (es('js-mt-planilla')) { if (foco_) emp_ = foco_.d; return fPlanilla(); }
    if (es('js-mt-cruzar')) return abrirFoco({ id: 'CRUZAR:' + emp_.empresa.empresa_id, tipo: 'CRUZAR', empresa_id: emp_.empresa.empresa_id, empresa: emp_.empresa.nombre, responsable_email: emp_.empresa.responsable_email });
    if (es('js-mt-obra')) { b.disabled = true; return hacer('guardarMigTrabEmpresa', { empresa_id: emp_.empresa.empresa_id, obra: { excel: at('excel'), gde: at('gde'), quitar: at('quitar') === '1' } }, at('quitar') ? 'Deshecho.' : 'Guardado: se comparó de nuevo.'); }
    if (es('js-mt-emp-editar')) return fEmpresa();
    if (es('js-mt-emp-dec')) return decidirEmpresa(at('accion'));
    if (es('js-mt-corregida')) return hacer('avisarMigTrabCorregida', { empresa_id: emp_.empresa.empresa_id }, 'La supervisión puede volver a revisarla.');
    if (es('js-mt-cons-nueva')) return fConsulta(null);
    if (es('js-mt-cons-editar')) return fConsulta(emp_.consultas.filter(function (x) { return x.consulta_id === at('id'); })[0]);
    if (es('js-mt-cons')) return moverConsulta(at('id'), at('accion'));
    if (es('js-mt-listado')) return hacer('guardarMigTrabEmpresa', { empresa_id: emp_.empresa.empresa_id, listado: at('v') }, 'Guardado.');
    if (es('js-mt-fuera-nueva')) { if (foco_) emp_ = foco_.d; return fFuera(null); }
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
  document.addEventListener('change', function (ev) {
    var i = ev.target;
    if (raiz_ && i.classList && raiz_.contains(i)) {
      if (i.classList.contains('js-mt-lote-arch')) return sumarArchivos([].slice.call(i.files));
      if (i.classList.contains('js-mt-falta-arch')) { var lo = p_.lotes.filter(function (x) { return x.lote_id === i.getAttribute('data-l'); })[0]; if (!lo || !i.files[0]) return; lote_ = { lote_id: lo.lote_id, recibido: lo.recibido, remitente: lo.remitente, items: [] }; return sumarArchivos([i.files[0]], i.getAttribute('data-n')); }
      if (i.classList.contains('js-mt-li-nom')) { lote_.items[Number(i.getAttribute('data-i'))].nombre = i.value.trim(); lote_.previa = null; return revisarLote(true); }
      if (i.classList.contains('js-mt-li-modo')) { lote_.items[Number(i.getAttribute('data-i'))].modo = i.checked ? 'REEMPLAZAR' : ''; return revisarLote(true); }
      if (i.classList.contains('js-mt-lf')) { lote_[i.name] = i.value; return; }
      if (i.classList.contains('js-mt-zr')) { var kz = i.getAttribute('data-z'); z_[kz] = i.type === 'checkbox' ? (i.checked ? '1' : '0') : i.value; delete z_.msj0; delete z_.msj1; var sy = window.scrollY; pintar(); window.scrollTo(0, sy); var nz = raiz_.querySelector('[data-z="' + kz + '"]'); if (nz) nz.focus({ preventScroll: true }); return; }
    }
    if (foco_ && i.classList && i.classList.contains('js-mt-archivo')) { var ar = i.files[0]; if (!ar) return; leerArchivo(ar).then(function (x) { return verCruce(x, ar.name); }, function (er) { aviso(er.message || 'No se pudo leer el archivo.', 'error'); }); return; }
    if (!foco_ || !raiz_ || !i.closest || !raiz_.contains(i) || !i.closest('.mt-foco')) return;
    var k = i.getAttribute('data-k'), b = borr();
    if (i.classList.contains('js-mt-ok')) { guardarNombres(); b['ok_' + k] = i.checked ? '1' : ''; }
    else if (i.classList.contains('js-mt-g')) { guardarNombres(); b['g_' + k] = i.checked ? '1' : ''; }
    else if (i.classList.contains('js-mt-re')) guardarNombres();
    else return guardarNombres();
    var sel = i.name ? '[name="' + i.name + '"][value="' + i.value + '"]' : '[data-k="' + k + '"]';
    repintarFoco(); var n = raiz_.querySelector('.mt-foco ' + sel); if (n) n.focus({ preventScroll: true });
  });
  document.addEventListener('input', function (ev) {
    var i = ev.target;
    if (raiz_ && i.getAttribute && i.getAttribute('data-z') && !i.classList.contains('js-mt-zr') && raiz_.contains(i)) { z_[i.getAttribute('data-z')] = i.value; return; }
    if (lote_ && i.classList && i.classList.contains('js-mt-lf')) { lote_[i.name] = i.value; return; }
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
  function refrescar() { if (raiz_ && p_ && !foco_ && !lote_ && !document.querySelector('.sx2-drawer') && !raiz_.contains(document.activeElement)) cargar(); }
  window.SigsoMigTrab = { montar: montar, abrir: abrir, refrescar: refrescar };
})();
