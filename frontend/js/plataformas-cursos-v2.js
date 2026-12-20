/**
 * plataformas-cursos-v2.js — Plataformas 2.0: formación y habilitación POR PLATAFORMA (2026-12-09).
 *
 * Vistas (biblioteca-v2.js las monta):
 *   formplat     Mi formación › Por plataforma: mis cursos (GDE, Gestión Integral, HomePymes Digital,
 *                Tasky, AZEMI), qué me falta para habilitarme, rendir módulos, mis certificados de nivel
 *                y las inducciones internas.
 *   matrizform   Equipo › Por plataforma: matriz persona × plataforma con nivel y %, alertas, y el
 *                detalle de cada celda (módulos, intentos, pedidos revisados, comentarios). Ahí la
 *                encargada asigna, declara niveles, evalúa la práctica y confirma.
 *   cursosplat   Configuración › Cursos: cursos, módulos y banco de preguntas (lo editan quien
 *                administra y la encargada; la jefatura lo ve completo).
 * Backend: backend/logica/plataformasCursos.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, datos(v), recargar(v), pintar, descargarPdf }
  var detalle_ = null; // { d (drawer), email, plataforma }
  var abiertos_ = {}; // cursos abiertos en el editor
  var TONO_NIVEL = { FORMACION: 'info', HABILITADA: 'ok', FORMADORA: 'primario' };
  var TONO_MOD = { APROBADO: 'ok', VISTO: 'ok', REPROBADO: 'critico', PENDIENTE: 'neutro', PREPARACION: 'neutro' };
  var TXT_MOD = { APROBADO: 'Aprobado', VISTO: 'Visto', REPROBADO: 'No aprobado aún', PENDIENTE: 'Pendiente', PREPARACION: 'En preparación' };
  var TXT_TIPO = { OBLIGATORIO: 'Obligatorio', COMPLEMENTARIO: 'Complementario', PREPARACION: 'En preparación' };
  var CRITERIOS = [['flujo', 'Conoce el flujo'], ['sin_ayuda', 'Resuelve sin ayuda'], ['explica', 'Explica bien al cliente'], ['registra', 'Registra lo que hizo']];
  var ESCALA = ['', 'No lo hace', 'Con mucha ayuda', 'Con algo de ayuda', 'Bien', 'Muy bien'];

  function x_(v) { return ctx_ && ctx_.datos ? ctx_.datos(v) : null; }
  function fecha(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', year: 'numeric' });
  }
  function pct(n) { return n === null || n === undefined ? '—' : n + ' %'; }
  function color(c) { return /^#[0-9A-Fa-f]{6}$/.test(c || '') ? c : '#0B6478'; }
  function vacioCarga(x) {
    if (!x) return U.esqueleto('kpis', 3) + U.esqueleto('tabla', 5);
    return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
  }

  // --- Piezas comunes ----------------------------------------------------------------------------
  function materialesHtml(m) {
    if (!m.materiales || !m.materiales.length) return '';
    return '<span class="cu-videos">' + m.materiales.map(function (v) {
      if (!v.en_biblioteca || !v.link) return '<span class="cu-video cu-video--falta" title="Todavía no está en la Biblioteca">' + U.esc(v.codigo) + '</span>';
      return '<button type="button" class="cu-video js-cu-video' + (v.visto ? ' cu-video--visto' : '') + '" data-mat="' + U.esc(v.material_id) + '" data-link="' + U.esc(v.link) + '"' +
        ' title="' + U.esc((v.visto ? 'Ya lo viste · ' : 'Ver · ') + (v.titulo || v.codigo)) + '">' + U.ico(v.visto ? 'check' : 'ojo', 13) + U.esc(v.codigo) + '</button>';
    }).join('') + '</span>';
  }
  function moduloFila(m, propio) {
    var accion = '';
    if (propio && m.evaluable) {
      var faltaVer = (m.materiales || []).some(function (v) { return v.en_biblioteca && !v.visto; });
      accion = U.boton({ texto: m.estado === 'APROBADO' ? 'Mejorar nota' : m.estado === 'REPROBADO' ? 'Volver a rendir' : 'Rendir', icono: 'check', sm: true,
        variante: m.estado === 'APROBADO' ? 'fantasma' : 'primario', clase: 'js-cu-rendir', datos: { mod: m.modulo_id }, titulo: faltaVer ? 'Primero mira el material' : '' });
    }
    return '<li class="cu-mod">' +
      '<span class="cu-mod__punto cu-mod__punto--' + U.esc(m.estado.toLowerCase()) + '" aria-hidden="true"></span>' +
      '<span class="cu-mod__txt"><b>' + U.esc(m.titulo) + '</b>' +
        '<small>' + U.esc(TXT_TIPO[m.tipo] || m.tipo) + (m.version > 1 ? ' · versión ' + m.version : '') +
          (m.evaluable ? ' · ' + m.preguntas + ' preguntas en el banco' : m.tipo !== 'PREPARACION' ? ' · se aprueba viendo el material' : '') + '</small>' +
        materialesHtml(m) + '</span>' +
      '<span class="cu-mod__estado">' + U.badge(TXT_MOD[m.estado] || m.estado, TONO_MOD[m.estado] || 'neutro') +
        (m.mejor_pct !== null && m.mejor_pct !== undefined ? '<small>Mejor: ' + m.mejor_pct + ' % · ' + m.intentos + (m.intentos === 1 ? ' intento' : ' intentos') + '</small>' : '') + '</span>' +
      accion + '</li>';
  }
  function requisitosHtml(s) {
    return '<ul class="cu-req">' + (s.requisitos || []).map(function (r) {
      return '<li class="' + (r.ok ? 'cu-req--ok' : '') + '">' + U.ico(r.ok ? 'check' : 'reloj', 15) + '<span>' + U.esc(r.texto) + '</span><b>' + U.esc(r.detalle) + '</b></li>';
    }).join('') + '</ul>';
  }
  function notaHtml(s) {
    return '<div class="cu-nota">' +
      '<div><span>Evaluaciones</span><b>' + pct(s.eval_pct) + '</b><small>70 %</small></div>' +
      '<div><span>Práctica</span><b>' + pct(s.practica ? s.practica.pct : null) + '</b><small>30 %</small></div>' +
      '<div class="cu-nota__total"><span>Nota</span><b>' + pct(s.nota) + '</b><small>habilita con 85 %</small></div>' +
      '</div>';
  }
  function actualizacionHtml(s) {
    if (!s.actualizacion || !s.actualizacion.length) return '';
    return '<div class="cu-aviso' + (s.actualizacion.some(function (a) { return a.vencida; }) ? ' cu-aviso--rojo' : '') + '">' + U.ico('alerta', 16) +
      '<span><b>Actualización pendiente.</b> Sigues ' + U.esc((s.nivel_nombre || '').toLowerCase()) + ', pero tienes que aprobar: ' +
      s.actualizacion.map(function (a) { return '«' + U.esc(a.titulo) + '» (hasta el ' + U.esc(fecha(a.vence)) + (a.vencida ? ', vencido' : '') + ')'; }).join(', ') + '.</span></div>';
  }
  function cabPlat(s) {
    return '<div class="cu-plat__cab" style="--cu-color:' + color(s.color) + '">' +
      '<span class="cu-plat__nombre">' + U.esc(s.nombre) + '</span>' +
      (s.nivel ? U.badge(s.nivel_nombre + (s.declarado ? ' (declarado)' : ''), TONO_NIVEL[s.nivel] || 'neutro') : U.badge('Sin asignar', 'neutro')) +
      '</div>';
  }

  // --- Mi formación por plataforma -------------------------------------------------------------
  function vistaMia(x) {
    var mias = x.plataformas.filter(function (p) { return p.nivel; });
    var otras = x.plataformas.filter(function (p) { return !p.nivel; });
    var hab = mias.filter(function (p) { return p.nivel !== 'FORMACION'; }).length;
    var internosOk = x.internos.filter(function (p) { return p.completo; }).length;
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'medalla', tono: hab ? 'ok' : 'neutro', etiqueta: 'Habilitada en', valor: hab, unidad: hab === 1 ? 'plataforma' : 'plataformas' }) +
      U.kpi({ i: 1, icono: 'libro', tono: mias.length - hab ? 'info' : 'neutro', etiqueta: 'En formación', valor: mias.length - hab, unidad: 'plataformas' }) +
      U.kpi({ i: 2, icono: 'check', tono: internosOk === x.internos.length ? 'ok' : 'alerta', etiqueta: 'Inducciones internas', valor: internosOk + ' de ' + x.internos.length, unidad: 'completas' }) +
      '</div>';
    var tarjetas = mias.length ? mias.map(function (s, i) { return tarjetaPlat(s, i, x); }).join('') :
      U.card({ i: 3, clase: 'sx2-col-12', cuerpo: U.vacio({ icono: 'medalla', titulo: 'Todavía no tienes plataformas asignadas',
        texto: 'La encargada te asigna el curso de cada plataforma. Mientras tanto puedes avanzar en cualquiera de los cursos de abajo: lo que apruebes queda guardado.' }) });
    var internos = U.card({ i: 6, clase: 'sx2-col-12', titulo: 'Inducciones internas', sub: 'sin niveles', icono: 'check',
      cuerpo: x.internos.map(function (s) {
        return '<div class="cu-interno"><div class="cu-interno__cab"><b>' + U.esc(s.curso ? s.curso.titulo : s.nombre) + '</b>' +
          (s.completo ? U.badge('Completa', 'ok') : U.badge(s.avance + ' %', 'info')) + '</div>' +
          '<ul class="cu-mods">' + s.modulos.map(function (m) { return moduloFila(m, true); }).join('') + '</ul></div>';
      }).join('') || '<p class="pd-nada">No hay inducciones internas.</p>' });
    var explorar = otras.length ? U.card({ i: 7, clase: 'sx2-col-12', titulo: 'Otros cursos', sub: 'no asignados: puedes adelantar', icono: 'libro',
      cuerpo: otras.map(function (s) {
        var abierto = abiertos_['mia-' + s.plataforma];
        return '<div class="cu-otro"><button type="button" class="cu-otro__cab js-cu-abrir" data-k="mia-' + U.esc(s.plataforma) + '" aria-expanded="' + (abierto ? 'true' : 'false') + '">' +
          '<span class="cu-punto" style="background:' + color(s.color) + '"></span><b>' + U.esc(s.curso ? s.curso.titulo : s.nombre) + '</b>' +
          '<small>' + s.modulos.length + ' módulos · ' + s.avance + ' % de lo obligatorio</small>' + U.ico(abierto ? 'arriba' : 'abajo', 14) + '</button>' +
          (abierto ? '<ul class="cu-mods">' + s.modulos.map(function (m) { return moduloFila(m, true); }).join('') + '</ul>' : '') + '</div>';
      }).join('') }) : '';
    var coment = x.comentarios && x.comentarios.length ? U.card({ i: 8, clase: 'sx2-col-12', titulo: 'Lo que te ha dicho la encargada', icono: 'comentario',
      cuerpo: '<ul class="cu-hist">' + x.comentarios.map(function (c) {
        return '<li><small>' + U.esc(fecha(c.fecha)) + (c.plataforma ? ' · ' + U.esc(c.plataforma) : '') + ' · ' + U.esc(c.por || '') + '</small><span>' + U.esc(c.texto) + '</span></li>';
      }).join('') + '</ul>' }) : '';
    return kpis + '<div class="sx2-grid">' + tarjetas + coment + internos + explorar + '</div>';
  }
  function tarjetaPlat(s, i, x) {
    var cuerpo = cabPlat(s) + actualizacionHtml(s);
    if (s.nivel === 'FORMACION') {
      cuerpo += notaHtml(s) + '<h3 class="cu-sub">Para habilitarte</h3>' + requisitosHtml(s) +
        (s.lista_habilitar ? '<div class="cu-aviso cu-aviso--ok">' + U.ico('check', 16) + '<span><b>Cumples todo.</b> La encargada ya recibió el aviso para confirmar tu habilitación.</span></div>' : '');
    } else {
      cuerpo += '<p class="cu-nivel-txt">' + (s.nivel === 'FORMADORA' ? 'Formadora desde el ' + U.esc(fecha(s.formadora_en)) + ': das vistos buenos y sesiones internas.'
        : 'Habilitada desde el ' + U.esc(fecha(s.habilitada_en)) + ': tomas pedidos sin asignar, cierras sin revisión y capacitas a clientes de ' + U.esc(s.nombre) + '.') + '</p>' +
        (s.certificado_id ? U.boton({ texto: 'Descargar certificado', icono: 'descargar', sm: true, clase: 'js-cu-cert', datos: { cert: s.certificado_id } }) : '');
    }
    cuerpo += '<h3 class="cu-sub">Módulos</h3><ul class="cu-mods">' + s.modulos.map(function (m) { return moduloFila(m, true); }).join('') + '</ul>';
    return U.card({ i: 3 + i, clase: 'sx2-col-6 cu-plat', cuerpo: cuerpo });
  }

  // --- Rendir un módulo ------------------------------------------------------------------------
  function rendir(moduloId) {
    ctx_.api('empezarModuloPlat', { modulo_id: moduloId }).then(function (r) {
      if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo empezar.', 'error'); return; }
      var e = r.data;
      var campos = '<p class="pd-ayuda">' + e.preguntas.length + ' preguntas al azar del banco del módulo. Se aprueba con ' + e.nota_minima + ' %. Cada intento trae otras preguntas.</p>' +
        e.preguntas.map(function (p, i) {
          return '<fieldset class="cu-preg"><legend><span>' + (i + 1) + '.</span> ' + U.esc(p.texto) + '</legend>' + p.opciones.map(function (o, j) {
            return '<label class="cu-op"><input type="radio" name="' + U.esc(p.id) + '" value="' + j + '"><span>' + U.esc(o) + '</span></label>';
          }).join('') + '</fieldset>';
        }).join('');
      U.formulario({
        titulo: e.titulo, subtitulo: '<span class="bb3-sub">Evaluación del módulo</span>', campos: campos, boton: 'Entregar', ocupado: 'Corrigiendo…', ancho: true,
        preparar: function (d) {
          var falta = e.preguntas.filter(function (p) { return d[p.id] === undefined; }).length;
          return falta ? 'Responde todas las preguntas (faltan ' + falta + ').' : d;
        },
        enviar: function (d) { return ctx_.api('responderModuloPlat', { intento_id: e.intento_id, respuestas: d }); },
        listo: function (res) {
          var o = res.data || {};
          ctx_.aviso(o.aprobado ? '¡Aprobado con ' + o.pct + ' %!' : 'Obtuviste ' + o.pct + ' %. Repasa el material y vuelve a intentarlo en 2 minutos.', o.aprobado ? 'exito' : 'alerta');
          ctx_.recargar('formplat');
        }
      });
    });
  }
  function verVideo(btn) {
    var link = btn.getAttribute('data-link');
    if (link) window.open(link, '_blank', 'noopener');
    ctx_.api('marcarVistoBiblioteca', { material_id: btn.getAttribute('data-mat') }).then(function (r) {
      if (r && r.ok) ctx_.recargar(ctx_.vista());
      else if (r && r.message) ctx_.aviso(r.message, 'error');
    });
  }

  // --- Matriz persona × plataforma ----------------------------------------------------------------
  var TONO_ALERTA = { LISTA: 'ok', FORMADORA: 'primario', ACTUALIZACION: 'alerta', SIN_AVANCE: 'alerta', SIN_NIVEL: 'neutro' };
  var TXT_ALERTA = { LISTA: 'Lista para habilitar', FORMADORA: 'Puede ser formadora', ACTUALIZACION: 'Actualización pendiente', SIN_AVANCE: '30 días sin avance', SIN_NIVEL: 'Sin nivel' };
  function vistaMatriz(x) {
    var alertas = x.alertas || [];
    var cuentas = {};
    alertas.forEach(function (a) { cuentas[a.tipo] = (cuentas[a.tipo] || 0) + 1; });
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'medalla', tono: cuentas.LISTA ? 'ok' : 'neutro', etiqueta: 'Listas para habilitar', valor: cuentas.LISTA || 0, unidad: 'esperan tu confirmación' }) +
      U.kpi({ i: 1, icono: 'alerta', tono: cuentas.ACTUALIZACION ? 'alerta' : 'neutro', etiqueta: 'Actualización pendiente', valor: cuentas.ACTUALIZACION || 0, unidad: 'personas × plataforma' }) +
      U.kpi({ i: 2, icono: 'reloj', tono: cuentas.SIN_AVANCE ? 'alerta' : 'neutro', etiqueta: 'Sin avance', valor: cuentas.SIN_AVANCE || 0, unidad: 'hace 30 días o más' }) +
      '</div>';
    var listaAl = alertas.length ? '<ul class="pd-lista">' + alertas.map(function (a) {
      return '<li><button type="button" class="pd-item js-cu-celda" data-email="' + U.esc(a.email) + '" data-plat="' + U.esc(a.plataforma || (x.plataformas[0] || {}).id || '') + '">' +
        U.badge(TXT_ALERTA[a.tipo], TONO_ALERTA[a.tipo]) + '<span class="pd-item__txt"><b>' + U.esc(a.nombre) + '</b><small>' + U.esc(a.texto) + '</small></span>' + U.ico('derecha', 14) + '</button></li>';
    }).join('') + '</ul>' : '<p class="pd-nada">Nada pendiente.</p>';
    var cab = '<tr><th scope="col">Persona</th>' + x.plataformas.map(function (p) {
      return '<th scope="col"><span class="cu-punto" style="background:' + color(p.color) + '"></span>' + U.esc(p.nombre) + '</th>';
    }).join('') + '<th scope="col">Inducciones</th></tr>';
    var filas = x.personas.map(function (pe) {
      return '<tr><th scope="row">' + U.persona({ nombre: pe.nombre, email: pe.email, cargo: pe.rol === 'PRACTICANTE' ? 'Practicante' : pe.rol === 'ENCARGADA' ? 'Encargada' : 'Equipo' }) + '</th>' +
        x.plataformas.map(function (p) {
          var c = pe.celdas[p.id] || {};
          var marca = c.lista_habilitar || c.lista_formadora ? '<i class="cu-celda__marca cu-celda__marca--ok" title="Lista"></i>' : c.actualizacion ? '<i class="cu-celda__marca" title="Actualización pendiente"></i>' : '';
          var dentro = c.nivel
            ? '<span class="cu-celda__nivel cu-celda__nivel--' + c.nivel.toLowerCase() + '">' + U.esc(c.nivel_nombre) + (c.declarado ? '*' : '') + '</span><small>' + (c.nota !== null ? 'nota ' + c.nota + ' %' : c.nivel !== 'FORMACION' && c.declarado ? 'declarado' : c.avance + ' % de módulos') + '</small>'
            : '<span class="cu-celda__vacia">—</span>';
          return '<td><button type="button" class="cu-celda js-cu-celda" data-email="' + U.esc(pe.email) + '" data-plat="' + U.esc(p.id) + '" aria-label="' + U.esc(pe.nombre + ' en ' + p.nombre + ': ' + (c.nivel_nombre || 'sin asignar')) + '">' + marca + dentro + '</button></td>';
        }).join('') +
        '<td class="cu-celda-int">' + (pe.internos || []).map(function (it) {
          return '<span title="' + U.esc(it.plataforma) + '">' + U.badge((it.plataforma === 'PORTALASESOR' ? 'PortalAsesor' : it.plataforma) + ' ' + it.avance + ' %', it.completo ? 'ok' : 'neutro', true) + '</span>';
        }).join(' ') + '</td></tr>';
    }).join('');
    return kpis + '<div class="sx2-grid">' +
      (alertas.length ? U.card({ i: 3, clase: 'sx2-col-12', titulo: 'Necesita atención', icono: 'campana', cuerpo: listaAl }) : '') +
      U.card({ i: 4, clase: 'sx2-col-12', titulo: 'Persona × plataforma', sub: x.puede.editar ? 'toca una celda para asignar, evaluar o confirmar' : 'toca una celda para ver el detalle', icono: 'tabla', sinRelleno: true,
        cuerpo: '<div class="sx2-tabla-wrap"><table class="sx2-tabla cu-matriz"><thead>' + cab + '</thead><tbody>' + (filas || '<tr><td colspan="9">Agrega al equipo en Formación del equipo.</td></tr>') + '</tbody></table></div>' +
          '<p class="pd-pie cu-leyenda">' + U.ico('info', 14) + ' En formación → Habilitada (85 % y 10 pedidos con visto bueno) → Formadora (3 meses y 90 %). * = nivel declarado por la encargada al partir.</p>' }) +
      '</div>';
  }

  // --- Detalle de una celda ---------------------------------------------------------------------
  function abrirDetalle(email, plataforma) {
    detalle_ = { email: email, plataforma: plataforma, d: U.drawer({ titulo: 'Formación', cuerpo: U.esqueleto('tabla', 5), alCerrar: function () { detalle_ = null; } }) };
    cargarDetalle();
  }
  function cargarDetalle() {
    if (!detalle_) return;
    var yo = detalle_;
    ctx_.api('getDetalleFormacionPlat', { email: yo.email, plataforma: yo.plataforma }).then(function (r) {
      if (detalle_ !== yo) return;
      if (!r || !r.ok) { yo.d.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      yo.datos = r.data;
      var t = yo.d.el.querySelector('.sx2-drawer__titulo');
      if (t) t.textContent = r.data.persona.nombre + ' · ' + r.data.estado.nombre;
      yo.d.cuerpo(detalleHtml(r.data));
    });
  }
  function detalleHtml(d) {
    var s = d.estado, ed = d.puede.editar;
    var acc = [];
    if (ed) {
      if (!s.nivel) acc.push(U.boton({ texto: 'Asignar el curso', icono: 'mas', variante: 'primario', clase: 'js-cu-asignar' }));
      if (s.lista_habilitar) acc.push(U.boton({ texto: 'Confirmar habilitación', icono: 'medalla', variante: 'primario', clase: 'js-cu-confirmar', datos: { nivel: 'HABILITADA' } }));
      if (s.lista_formadora) acc.push(U.boton({ texto: 'Confirmar formadora', icono: 'medalla', variante: 'primario', clase: 'js-cu-confirmar', datos: { nivel: 'FORMADORA' } }));
      if (s.nivel) acc.push(U.boton({ texto: 'Evaluar práctica', icono: 'estrella', clase: 'js-cu-practica' }));
      acc.push(U.boton({ texto: 'Comentar', icono: 'comentario', clase: 'js-cu-comentar' }));
      acc.push(U.boton({ texto: s.nivel ? 'Cambiar nivel' : 'Declarar nivel', icono: 'editar', variante: 'fantasma', clase: 'js-cu-declarar' }));
      if (s.nivel) acc.push(U.boton({ texto: 'Quitar plataforma', icono: 'basura', variante: 'fantasma', clase: 'js-cu-quitar' }));
    }
    if (d.certificado) acc.push(U.boton({ texto: 'Certificado ' + d.certificado.folio, icono: 'descargar', variante: 'fantasma', clase: 'js-cu-cert', datos: { cert: d.certificado.certificado_id } }));
    var crit = s.practica ? '<ul class="cu-crit">' + (d.criterios || CRITERIOS).map(function (c) {
      var n = Number(s.practica.criterios[c[0]]) || 0;
      return '<li><span>' + U.esc(c[1]) + '</span><span class="cu-estrellas" aria-label="' + n + ' de 5">' + '●●●●●'.slice(0, n) + '<i>' + '●●●●●'.slice(n) + '</i></span><b>' + U.esc(ESCALA[n] || '') + '</b></li>';
    }).join('') + '</ul>' + (s.practica.comentario ? '<p class="pd-ayuda">«' + U.esc(s.practica.comentario) + '»</p>' : '') : '<p class="pd-nada">La encargada todavía no evalúa la práctica en esta plataforma.</p>';
    return cabPlat(s) + (acc.length ? '<div class="cu-acciones">' + acc.join('') + '</div>' : '') + actualizacionHtml(s) +
      (s.nivel === 'FORMACION' || !s.nivel ? notaHtml(s) + '<h3 class="cu-sub">Para habilitar</h3>' + requisitosHtml(s) : notaHtml(s)) +
      '<h3 class="cu-sub">Práctica</h3>' + crit +
      '<h3 class="cu-sub">Módulos</h3><ul class="cu-mods">' + s.modulos.map(function (m) { return moduloFila(m, d.puede.es_propio); }).join('') + '</ul>' +
      '<h3 class="cu-sub">Intentos</h3>' + (d.intentos.length ? '<ul class="cu-hist">' + d.intentos.map(function (i) {
        return '<li><small>' + U.esc(fecha(i.fecha)) + (i.version > 1 ? ' · v' + i.version : '') + '</small><span>' + U.esc(i.titulo) + '</span>' + U.badge(i.pct + ' %', i.aprobado ? 'ok' : 'critico', true) + '</li>';
      }).join('') + '</ul>' : '<p class="pd-nada">Todavía no rinde módulos.</p>') +
      '<h3 class="cu-sub">Pedidos revisados en ' + U.esc(s.nombre) + '</h3>' + (d.pedidos.length ? '<ul class="cu-hist">' + d.pedidos.map(function (p) {
        return '<li><small>' + U.esc(p.numero) + ' · ' + U.esc(fecha(p.fecha)) + '</small><span>' + U.esc(p.titulo) + (p.cliente ? ' · ' + U.esc(p.cliente) : '') + '</span>' +
          U.badge(p.revisado ? 'Visto bueno' : 'Por revisar', p.revisado ? 'ok' : 'info', true) + '</li>';
      }).join('') + '</ul>' : '<p class="pd-nada">Sin pedidos revisados en esta plataforma.</p>') +
      '<h3 class="cu-sub">Historia y comentarios</h3>' + (d.historia.length ? '<ul class="cu-hist">' + d.historia.map(function (h) {
        return '<li><small>' + U.esc(fecha(h.fecha)) + ' · ' + U.esc(h.por || '') + '</small><span>' + U.esc(h.texto) + '</span></li>';
      }).join('') + '</ul>' : '<p class="pd-nada">Sin movimientos.</p>');
  }
  function trasCambio(r, texto) {
    if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
    if (texto) ctx_.aviso(texto, 'exito');
    ctx_.recargar('matrizform');
    if (detalle_ && detalle_.d) { var em = detalle_.email, pl = detalle_.plataforma; abrirDetalle(em, pl); }
  }
  function accionDetalle(tipo, btn) {
    var dt = detalle_;
    if (!dt || !dt.datos) return;
    var base = { email: dt.email, plataforma: dt.plataforma };
    var nombre = dt.datos.persona.nombre, plat = dt.datos.estado.nombre;
    if (tipo === 'asignar') { ctx_.api('asignarPlataformaPlat', base).then(function (r) { trasCambio(r, 'Curso de ' + plat + ' asignado a ' + nombre + '.'); }); return; }
    if (tipo === 'quitar') {
      U.confirmar({ titulo: '¿Quitar ' + plat + ' a ' + nombre + '?', texto: 'Deja de tener nivel en esa plataforma: lo que resuelva ahí volverá a pasar por revisión. Sus intentos quedan guardados.', boton: 'Quitar', peligro: true })
        .then(function (si) { if (si) ctx_.api('asignarPlataformaPlat', Object.assign({ quitar: true }, base)).then(function (r) { trasCambio(r, 'Plataforma quitada.'); }); });
      return;
    }
    if (tipo === 'confirmar') {
      var nivel = btn.getAttribute('data-nivel');
      U.confirmar({ titulo: nivel === 'FORMADORA' ? '¿Confirmar a ' + nombre + ' como formadora en ' + plat + '?' : '¿Habilitar a ' + nombre + ' en ' + plat + '?',
        texto: 'Se emite su certificado con tu firma' + (nivel === 'FORMADORA' ? ' y reemplaza al anterior.' : '.'), boton: 'Confirmar' })
        .then(function (si) { if (si) ctx_.api('confirmarNivelPlat', Object.assign({ nivel: nivel }, base)).then(function (r) { trasCambio(r, r && r.ok ? 'Listo: certificado folio ' + r.data.folio + '.' : ''); }); });
      return;
    }
    if (tipo === 'comentar') {
      U.formulario({ titulo: 'Comentario para ' + nombre, subtitulo: '<span class="bb3-sub">' + U.esc(plat) + ' · le llega como aviso</span>',
        campos: U.campo('Comentario', '<textarea class="sx2-input" name="texto" rows="4" required></textarea>'),
        enviar: function (d) { return ctx_.api('comentarFormacionPlat', Object.assign({ texto: d.texto }, base)); },
        listo: function (r) { trasCambio(r, 'Comentario enviado.'); } });
      return;
    }
    if (tipo === 'declarar') {
      var actual = dt.datos.estado.nivel || '';
      U.formulario({ titulo: 'Nivel de ' + nombre + ' en ' + plat, subtitulo: '<span class="bb3-sub">Para el equipo que ya trabaja: se declara sin rendir y no emite certificado</span>',
        campos: U.campo('Nivel', '<select class="sx2-input" name="nivel" required>' + [['FORMACION', 'En formación'], ['HABILITADA', 'Habilitada'], ['FORMADORA', 'Formadora']].map(function (n) {
          return '<option value="' + n[0] + '"' + (n[0] === actual ? ' selected' : '') + '>' + n[1] + '</option>';
        }).join('') + '</select>') + U.campo('Por qué', '<textarea class="sx2-input" name="comentario" rows="3" placeholder="Ej.: lleva un año atendiendo clientes de esta plataforma"></textarea>'),
        enviar: function (d) { return ctx_.api('declararNivelPlat', Object.assign({ nivel: d.nivel, comentario: d.comentario }, base)); },
        listo: function (r) { trasCambio(r, 'Nivel guardado.'); } });
      return;
    }
    if (tipo === 'practica') {
      var prev = (dt.datos.estado.practica && dt.datos.estado.practica.criterios) || {};
      U.formulario({ titulo: 'Práctica de ' + nombre, subtitulo: '<span class="bb3-sub">' + U.esc(plat) + ' · vale el 30 % de la nota</span>',
        campos: CRITERIOS.map(function (c) {
          return '<fieldset class="cu-escala"><legend>' + U.esc(c[1]) + '</legend><div>' + [1, 2, 3, 4, 5].map(function (n) {
            return '<label title="' + ESCALA[n] + '"><input type="radio" name="' + c[0] + '" value="' + n + '"' + (Number(prev[c[0]]) === n ? ' checked' : '') + '><span>' + n + '</span></label>';
          }).join('') + '</div><small>1 = No lo hace · 3 = Con algo de ayuda · 5 = Muy bien</small></fieldset>';
        }).join('') + U.campo('Comentario', '<textarea class="sx2-input" name="comentario" rows="3"></textarea>', 'Lo ve la persona en su formación.'),
        preparar: function (d) {
          var falta = CRITERIOS.filter(function (c) { return !d[c[0]]; });
          return falta.length ? 'Falta poner nota en «' + falta[0][1] + '».' : d;
        },
        enviar: function (d) {
          var cr = {}; CRITERIOS.forEach(function (c) { cr[c[0]] = Number(d[c[0]]); });
          return ctx_.api('guardarPracticaPlat', Object.assign({ criterios: cr, comentario: d.comentario }, base));
        },
        listo: function (r) { trasCambio(r, 'Práctica guardada: ' + r.data.pct + ' %.'); } });
    }
  }

  // --- Editor de cursos -----------------------------------------------------------------------
  function vistaCursos(x) {
    var ed = x.puede.editar;
    var porTipo = function (tipo) { return x.cursos.filter(function (c) { return c.tipo === tipo; }); };
    var tarjeta = function (c, i) {
      var abierto = abiertos_[c.curso_id];
      var cuerpo = '<div class="cu-curso__cab" style="--cu-color:' + color(c.color) + '">' +
        '<button type="button" class="cu-curso__abrir js-cu-abrir" data-k="' + U.esc(c.curso_id) + '" aria-expanded="' + (abierto ? 'true' : 'false') + '">' +
        '<span class="cu-plat__nombre">' + U.esc(c.titulo) + '</span><small>' + c.modulos.length + ' módulos · ' +
        c.modulos.filter(function (m) { return m.tipo === 'OBLIGATORIO'; }).length + ' obligatorios</small>' + U.ico(abierto ? 'arriba' : 'abajo', 16) + '</button>' +
        (ed ? U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar curso', sm: true, variante: 'fantasma', clase: 'js-cu-curso', datos: { curso: c.curso_id } }) : '') + '</div>';
      if (abierto) {
        cuerpo += (c.descripcion ? '<p class="pd-ayuda">' + U.esc(c.descripcion) + '</p>' : '') + '<ul class="cu-mods cu-mods--ed">' + c.modulos.map(function (m) {
          var poco = m.tipo !== 'PREPARACION' && m.n_preguntas > 0 && m.n_preguntas < x.min_preguntas;
          var vacio = m.tipo === 'OBLIGATORIO' && !m.n_preguntas && !m.materiales.some(function (v) { return v.en_biblioteca; });
          return '<li class="cu-mod"><span class="cu-mod__txt"><b>' + U.esc(m.titulo) + '</b><small>' + U.esc(TXT_TIPO[m.tipo]) + ' · versión ' + m.version + ' desde el ' + U.esc(fecha(m.vigente_desde)) +
            ' · ' + m.n_preguntas + ' preguntas' + (m.n_preguntas > x.preguntas_por_intento ? ' (salen ' + x.preguntas_por_intento + ' al azar)' : '') + '</small>' + materialesHtml(m) +
            (poco ? '<small class="pd-rojo">Necesita al menos ' + x.min_preguntas + ' preguntas para evaluarse.</small>' : '') +
            (vacio ? '<small class="pd-rojo">Obligatorio sin preguntas ni material en la Biblioteca: nadie puede completarlo.</small>' : '') + '</span>' +
            '<span class="cu-mod__btns">' + U.boton({ texto: 'Preguntas', icono: 'lista', sm: true, clase: 'js-cu-preguntas', datos: { mod: m.modulo_id } }) +
            (ed ? U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar módulo', sm: true, variante: 'fantasma', clase: 'js-cu-modulo', datos: { mod: m.modulo_id } }) : '') + '</span></li>';
        }).join('') + '</ul>' + (ed ? U.boton({ texto: 'Agregar módulo', icono: 'mas', sm: true, clase: 'js-cu-modulo', datos: { curso: c.curso_id } }) : '');
      }
      return U.card({ i: i, clase: 'sx2-col-12 cu-curso', cuerpo: cuerpo });
    };
    var aviso = '<div class="cu-aviso">' + U.ico('info', 16) + '<span>' + (ed ? 'Lo que cambies aquí se aplica de inmediato. Si un video cambió mucho, edita el módulo y marca <b>versión nueva</b>: hay que volver a rendirlo y las habilitadas tienen 30 días.'
      : 'Puedes ver los cursos completos, con sus respuestas. Los editan quien administra y la encargada.') + '</span></div>';
    var i = 0;
    return aviso + '<h2 class="cu-titulo-sec">Plataformas (con niveles)</h2><div class="sx2-grid">' + porTipo('PLATAFORMA').map(function (c) { return tarjeta(c, i++); }).join('') + '</div>' +
      '<h2 class="cu-titulo-sec">Inducciones internas (sin niveles)</h2><div class="sx2-grid">' + porTipo('INTERNA').map(function (c) { return tarjeta(c, i++); }).join('') + '</div>';
  }
  function cursoDe(x, id) { return x.cursos.filter(function (c) { return c.curso_id === id; })[0]; }
  function moduloDe(x, id) { for (var i = 0; i < x.cursos.length; i++) for (var j = 0; j < x.cursos[i].modulos.length; j++) if (x.cursos[i].modulos[j].modulo_id === id) return { c: x.cursos[i], m: x.cursos[i].modulos[j] }; return null; }
  function listaCodigos(x) {
    return '<datalist id="cu-codigos">' + (x.codigos || []).map(function (c) { return '<option value="' + U.esc(c.codigo) + '">' + U.esc(c.titulo) + '</option>'; }).join('') + '</datalist>';
  }
  function formCurso(cursoId) {
    var x = x_('cursosplat'), c = cursoId ? cursoDe(x, cursoId) : null;
    U.formulario({
      titulo: c ? 'Editar curso' : 'Nuevo curso interno', subtitulo: '<span class="bb3-sub">' + (c ? U.esc(c.nombre_plataforma) : 'Inducción sin niveles: procesos de SIGSO, PortalAsesor u otra herramienta interna') + '</span>',
      campos: U.campo('Título', '<input class="sx2-input" name="titulo" required value="' + U.esc(c ? c.titulo : '') + '">') +
        U.campo('Descripción', '<textarea class="sx2-input" name="descripcion" rows="3">' + U.esc(c ? c.descripcion : '') + '</textarea>') +
        (c ? '<p class="pd-ayuda"><button type="button" class="sx2-enlace pd-rojo js-cu-borrar-curso" data-curso="' + U.esc(c.curso_id) + '">Borrar este curso</button></p>' : ''),
      enviar: function (d) { return ctx_.api('guardarCursoPlat', c ? { curso_id: c.curso_id, titulo: d.titulo, descripcion: d.descripcion } : { tipo: 'INTERNA', titulo: d.titulo, descripcion: d.descripcion }); },
      aviso: 'Curso guardado.', listo: function () { ctx_.recargar('cursosplat'); }
    });
  }
  function formModulo(cursoId, moduloId) {
    var x = x_('cursosplat'), f = moduloId ? moduloDe(x, moduloId) : null, m = f ? f.m : null;
    U.formulario({
      titulo: m ? 'Editar módulo' : 'Nuevo módulo', subtitulo: '<span class="bb3-sub">' + U.esc((f ? f.c : cursoDe(x, cursoId)).titulo) + '</span>',
      campos: U.campo('Título', '<input class="sx2-input" name="titulo" required value="' + U.esc(m ? m.titulo : '') + '">') +
        U.campo('De qué trata', '<textarea class="sx2-input" name="descripcion" rows="2">' + U.esc(m ? m.descripcion : '') + '</textarea>') +
        U.campo('Tipo', '<select class="sx2-input" name="tipo">' + (x.tipos_modulo || []).map(function (t) {
          return '<option value="' + t[0] + '"' + ((m ? m.tipo : 'OBLIGATORIO') === t[0] ? ' selected' : '') + '>' + t[1] + '</option>';
        }).join('') + '</select>', 'Obligatorio cuenta para habilitar · Complementario suma pero no exige · En preparación: se ve, sin evaluación.') +
        U.campo('Videos de la Biblioteca', '<input class="sx2-input" name="codigos" list="cu-codigos" value="' + U.esc(m ? m.codigos.join(', ') : '') + '" placeholder="Ej.: GDE-13, GDE-14">', 'Códigos separados por coma. Hay que verlos antes de rendir.') +
        listaCodigos(x) +
        (m ? '<label class="cu-check"><input type="checkbox" name="nueva_version" value="1"><span><b>Versión nueva</b> (el video cambió mucho): se vuelve a rendir y las habilitadas quedan con actualización pendiente por 30 días.</span></label>' +
          '<p class="pd-ayuda"><button type="button" class="sx2-enlace pd-rojo js-cu-borrar-mod" data-mod="' + U.esc(m.modulo_id) + '">Borrar este módulo</button></p>' : ''),
      enviar: function (d) {
        return ctx_.api('guardarModuloPlat', { modulo_id: m ? m.modulo_id : '', curso_id: cursoId || '', titulo: d.titulo, descripcion: d.descripcion, tipo: d.tipo, codigos: d.codigos, nueva_version: !!d.nueva_version });
      },
      aviso: function (r) { return r.data && r.data.version > 1 && !m ? 'Módulo guardado.' : (m && r.data && r.data.version > m.version ? 'Versión ' + r.data.version + ' publicada.' : 'Módulo guardado.'); },
      listo: function () { ctx_.recargar('cursosplat'); }
    });
  }
  function abrirPreguntas(moduloId) {
    var x = x_('cursosplat'), f = moduloDe(x, moduloId);
    if (!f) return;
    var ed = x.puede.editar, m = f.m;
    var cuerpo = '<p class="pd-ayuda">' + m.n_preguntas + ' preguntas en el banco. Cada intento saca ' + x.preguntas_por_intento + ' al azar' +
      (m.n_preguntas < x.min_preguntas ? '; con menos de ' + x.min_preguntas + ' el módulo no se evalúa' : '') + '.</p>' +
      (ed ? U.boton({ texto: 'Agregar pregunta', icono: 'mas', variante: 'primario', sm: true, clase: 'js-cu-pregunta', datos: { mod: m.modulo_id } }) : '') +
      (x.puede.ver_respuestas ? '<ol class="cu-banco">' + m.preguntas.map(function (p) {
        return '<li><div class="cu-banco__q"><b>' + U.esc(p.texto) + '</b>' + (ed ? U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar pregunta', sm: true, variante: 'fantasma', clase: 'js-cu-pregunta', datos: { mod: m.modulo_id, preg: p.pregunta_id } }) : '') + '</div>' +
          '<ul>' + p.opciones.map(function (o, j) { return '<li class="' + (j === p.correcta ? 'cu-banco__ok' : '') + '">' + (j === p.correcta ? U.ico('check', 13) : '') + U.esc(o) + '</li>'; }).join('') + '</ul></li>';
      }).join('') + '</ol>' : '<p class="pd-nada">Las preguntas las ven la encargada y la jefatura.</p>');
    U.drawer({ titulo: m.titulo, subtitulo: '<span class="bb3-sub">Banco de preguntas · ' + U.esc(f.c.titulo) + '</span>', cuerpo: cuerpo });
  }
  function formPregunta(moduloId, preguntaId) {
    var x = x_('cursosplat'), f = moduloDe(x, moduloId);
    var p = preguntaId ? f.m.preguntas.filter(function (q) { return q.pregunta_id === preguntaId; })[0] : null;
    var ops = p ? p.opciones.slice() : ['', '', '', ''];
    while (ops.length < 4) ops.push('');
    U.formulario({
      titulo: p ? 'Editar pregunta' : 'Nueva pregunta', subtitulo: '<span class="bb3-sub">' + U.esc(f.m.titulo) + '</span>',
      campos: U.campo('Pregunta', '<textarea class="sx2-input" name="texto" rows="2" required>' + U.esc(p ? p.texto : '') + '</textarea>', 'Escríbela a partir de lo que dice el video.') +
        '<fieldset class="cu-alts"><legend>Alternativas · marca la correcta</legend>' + ops.map(function (o, j) {
          return '<label class="cu-alt"><input type="radio" name="correcta" value="' + j + '"' + (p && p.correcta === j ? ' checked' : '') + ' aria-label="Correcta: alternativa ' + (j + 1) + '">' +
            '<input class="sx2-input" name="op' + j + '" value="' + U.esc(o) + '" placeholder="Alternativa ' + (j + 1) + (j > 1 ? ' (opcional)' : '') + '"></label>';
        }).join('') + '</fieldset>' +
        (p ? '<p class="pd-ayuda"><button type="button" class="sx2-enlace pd-rojo js-cu-borrar-preg" data-preg="' + U.esc(p.pregunta_id) + '">Borrar esta pregunta</button></p>' : ''),
      preparar: function (d) {
        var opciones = [], correcta = -1;
        [0, 1, 2, 3].forEach(function (j) { if (d['op' + j]) { if (String(j) === d.correcta) correcta = opciones.length; opciones.push(d['op' + j]); } });
        if (opciones.length < 2) return 'Escribe al menos 2 alternativas.';
        if (correcta < 0) return 'Marca la alternativa correcta (y que tenga texto).';
        return { texto: d.texto, opciones: opciones, correcta: correcta };
      },
      enviar: function (d) { return ctx_.api('guardarPreguntaPlat', Object.assign({ modulo_id: moduloId, pregunta_id: p ? p.pregunta_id : '' }, d)); },
      aviso: 'Pregunta guardada.', listo: function () { ctx_.recargar('cursosplat', function () { abrirPreguntas(moduloId); }); }
    });
  }
  function borrar(accion, datos, que, despues) {
    U.confirmar({ titulo: '¿Borrar ' + que + '?', texto: 'Deja de aparecer en los cursos. Los intentos que ya se rindieron quedan guardados.', boton: 'Borrar', peligro: true }).then(function (si) {
      if (!si) return;
      ctx_.api(accion, Object.assign({ borrar: true }, datos)).then(function (r) {
        if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo borrar.', 'error'); return; }
        var abierto = document.querySelector('.sx2-drawer');
        if (abierto) { var c = abierto.querySelector('.js-sx2-drawer-cerrar'); if (c) c.click(); }
        ctx_.aviso('Borrado.', 'exito');
        ctx_.recargar('cursosplat', despues);
      });
    });
  }

  // --- Eventos ----------------------------------------------------------------------------------
  function click(ev) {
    var t = ev.target, b;
    if ((b = t.closest('.js-cu-video'))) { verVideo(b); return true; }
    if ((b = t.closest('.js-cu-rendir'))) { rendir(b.getAttribute('data-mod')); return true; }
    if ((b = t.closest('.js-cu-abrir'))) { var k = b.getAttribute('data-k'); abiertos_[k] = !abiertos_[k]; ctx_.pintar(); return true; }
    if ((b = t.closest('.js-cu-celda'))) { abrirDetalle(b.getAttribute('data-email'), b.getAttribute('data-plat')); return true; }
    if ((b = t.closest('.js-cu-cert'))) { descargar(b.getAttribute('data-cert'), b); return true; }
    if ((b = t.closest('.js-cu-curso'))) { formCurso(b.getAttribute('data-curso')); return true; }
    if ((b = t.closest('.js-cu-nuevo-curso'))) { formCurso(''); return true; }
    if ((b = t.closest('.js-cu-modulo'))) { formModulo(b.getAttribute('data-curso'), b.getAttribute('data-mod')); return true; }
    if ((b = t.closest('.js-cu-preguntas'))) { abrirPreguntas(b.getAttribute('data-mod')); return true; }
    return false;
  }
  // Lo que pasa dentro de los paneles (drawer), que viven fuera de la página.
  document.addEventListener('click', function (ev) {
    var t = ev.target, b;
    if (!t.closest || !t.closest('.sx2-drawer')) return;
    if ((b = t.closest('.js-cu-asignar'))) return accionDetalle('asignar', b);
    if ((b = t.closest('.js-cu-quitar'))) return accionDetalle('quitar', b);
    if ((b = t.closest('.js-cu-confirmar'))) return accionDetalle('confirmar', b);
    if ((b = t.closest('.js-cu-comentar'))) return accionDetalle('comentar', b);
    if ((b = t.closest('.js-cu-declarar'))) return accionDetalle('declarar', b);
    if ((b = t.closest('.js-cu-practica'))) return accionDetalle('practica', b);
    if ((b = t.closest('.js-cu-cert'))) return descargar(b.getAttribute('data-cert'), b);
    if ((b = t.closest('.js-cu-video'))) return verVideo(b);
    if ((b = t.closest('.js-cu-pregunta'))) return formPregunta(b.getAttribute('data-mod'), b.getAttribute('data-preg'));
    if ((b = t.closest('.js-cu-borrar-curso'))) return borrar('guardarCursoPlat', { curso_id: b.getAttribute('data-curso') }, 'este curso');
    if ((b = t.closest('.js-cu-borrar-mod'))) return borrar('guardarModuloPlat', { modulo_id: b.getAttribute('data-mod') }, 'este módulo');
    if ((b = t.closest('.js-cu-borrar-preg'))) {
      var f = null, x = x_('cursosplat'), id = b.getAttribute('data-preg');
      (x ? x.cursos : []).forEach(function (c) { c.modulos.forEach(function (m) { if (m.preguntas.some(function (p) { return p.pregunta_id === id; })) f = m.modulo_id; }); });
      return borrar('guardarPreguntaPlat', { pregunta_id: id }, 'esta pregunta', f ? function () { abrirPreguntas(f); } : null);
    }
  });
  function descargar(certId, btn) {
    if (btn) btn.disabled = true;
    ctx_.aviso('Preparando el certificado…');
    ctx_.api('descargarCertificadoPlat', { certificado_id: certId }).then(function (r) {
      if (btn) btn.disabled = false;
      if (r && r.ok && r.data && r.data.pdf_base64) ctx_.descargarPdf(r.data.pdf_base64, r.data.filename);
      else ctx_.aviso((r && r.message) || 'No se pudo generar el certificado.', 'error');
    });
  }

  window.SigsoPlatCursos = {
    VISTAS: ['formplat', 'matrizform', 'cursosplat'],
    conectar: function (ctx) { ctx_ = ctx; },
    acciones: function (vista, x) {
      if (!x || x.error || !x.puede) return '';
      if (vista === 'cursosplat' && x.puede.editar) return U.boton({ texto: 'Nuevo curso interno', icono: 'mas', variante: 'primario', clase: 'js-cu-nuevo-curso' });
      return '';
    },
    html: function (vista, x) {
      if (!x || x.error) return vacioCarga(x);
      var cuerpo = vista === 'formplat' ? vistaMia(x) : vista === 'matrizform' ? vistaMatriz(x) : vistaCursos(x);
      return '<div class="pc-vista cu-vista--' + vista + '">' + cuerpo + '</div>';
    },
    click: click, cambio: function () { return false; }, entrada: function () { return false; }
  };
})();
