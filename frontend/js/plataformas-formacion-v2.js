/**
 * plataformas-formacion-v2.js — Módulo Plataformas, etapa 2 (2026-12-08): Practicantes.
 *
 * Vista «practicantes» dentro de Plataformas › Formación (biblioteca-v2.js la monta).
 * Nota de práctica de 1 a 7 (decisión del dueño 08-12):
 *   40 % evaluaciones del material · 30 % tareas · 30 % evaluación de la encargada.
 * La encargada (o quien administra) pone tareas, las califica, evalúa los 5 criterios y
 * cierra la práctica (la nota queda congelada). La practicante ve su práctica y entrega
 * sus tareas; los criterios de la encargada los ve recién al cierre.
 * Abajo, para quien ve a todos: la formación del resto del equipo (inducción y certificados).
 * Backend: backend/logica/plataformasFormacion.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, recargar, pintar, datos() }
  var abierta_ = {}; // practicante → detalle de evaluaciones desplegado

  function d() { return ctx_ && ctx_.datos ? ctx_.datos() : null; }
  function nota(n) { return n === null || n === undefined || isNaN(n) ? '—' : Number(n).toFixed(1).replace('.', ','); }
  function tonoNota(n) { return n === null || n === undefined ? 'neutro' : n >= 5.5 ? 'ok' : n >= 4 ? 'primario' : 'alerta'; }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function porEmail(e) { return ((d() || {}).practicantes || []).filter(function (p) { return p.email === e; })[0]; }
  function tareaDe(p, id) { return (p.tareas || []).filter(function (t) { return t.tarea_id === id; })[0]; }
  var ESTADO_TAREA = { PENDIENTE: ['Pendiente', 'alerta'], ENTREGADA: ['Entregada · por revisar', 'info'], REVISADA: ['Revisada', 'ok'] };
  function pct(peso) { return Math.round(peso * 100) + ' %'; }

  // --- Vista ---------------------------------------------------------------------------------
  function vista(x) {
    var a = x.acceso || {};
    var ps = x.practicantes || [];
    var h = '';
    if (a.ve_todo) {
      var porRevisar = 0, enCurso = 0, notas = [];
      ps.forEach(function (p) {
        porRevisar += (p.tareas || []).filter(function (t) { return t.estado === 'ENTREGADA'; }).length;
        if (p.practica.estado !== 'CERRADA') enCurso++;
        if (p.nota.valor !== null) notas.push(p.nota.valor);
      });
      var prom = notas.length ? notas.reduce(function (s, n) { return s + n; }, 0) / notas.length : null;
      h += '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'equipo', tono: 'primario', etiqueta: 'Practicantes', valor: ps.length }) +
        U.kpi({ i: 1, icono: 'reloj', tono: 'info', etiqueta: 'En curso', valor: enCurso }) +
        U.kpi({ i: 2, icono: 'tareas', tono: porRevisar ? 'alerta' : 'ok', etiqueta: 'Tareas por revisar', valor: porRevisar }) +
        U.kpi({ i: 3, icono: 'medalla', tono: tonoNota(prom), etiqueta: 'Nota promedio', valor: nota(prom) }) +
        '</div>';
    }
    h += '<p class="sx2-tenue pf-regla">Nota de práctica de 1 a 7: <strong>' + pct(x.pesos.evaluaciones) + '</strong> evaluaciones del material · <strong>' +
      pct(x.pesos.tareas) + '</strong> tareas · <strong>' + pct(x.pesos.encargada) + '</strong> evaluación de la encargada. Aprueba con ' + nota(x.nota_aprueba) +
      '. Cada evaluación pasa a nota con la escala al ' + x.exigencia + ' %.</p>';
    if (!ps.length) {
      h += U.card({ cuerpo: U.vacio({ icono: 'equipo', titulo: a.ve_todo ? 'Todavía no hay practicantes' : 'No tienes una práctica registrada',
        texto: a.ve_todo ? 'Agrega a cada practicante en Clientes y plataformas › Equipo, con el rol «Practicante».' : 'Pídele a la encargada del departamento que te agregue como practicante.' }) });
    } else {
      h += ps.map(function (p, i) { return ficha(p, x, i); }).join('');
    }
    if (a.ve_todo && (x.equipo || []).length) h += equipoCard(x.equipo);
    return '<div class="pf-vista">' + h + '</div>';
  }

  function ficha(p, x, i) {
    var a = x.acceso || {};
    var pr = p.practica;
    var cerrada = pr.estado === 'CERRADA';
    var ev = p.evaluaciones;
    var notaTxt = '<div class="pf-nota pf-nota--' + tonoNota(p.nota.valor) + '"><span class="pf-nota__n">' + nota(p.nota.valor) + '</span><span class="pf-nota__et">' +
      (cerrada ? (p.nota.aprobado ? 'Aprobada · nota final' : 'Reprobada · nota final') : p.nota.valor === null ? 'Sin nota todavía' : p.nota.parcial ? 'Nota parcial' : 'Nota a la fecha') + '</span></div>';
    // Lo no rendido cuenta 1,0 al cerrar: se avisa cuánto quedaría si se cierra hoy.
    var faltan = ev.asignadas - ev.rendidas;
    if (!cerrada && faltan > 0 && p.notas.tareas !== null && p.notas.encargada !== null && p.notas.evaluaciones_cierre !== null) {
      var hoy = Math.round((p.notas.evaluaciones_cierre * x.pesos.evaluaciones + p.notas.tareas * x.pesos.tareas + p.notas.encargada * x.pesos.encargada) * 10) / 10;
      notaTxt = notaTxt.replace('</div>', '<span class="pf-nota__hoy">Si se cierra hoy: <strong>' + nota(hoy) + '</strong> (' + faltan +
        (faltan === 1 ? ' evaluación sin rendir cuenta' : ' evaluaciones sin rendir cuentan') + ' 1,0)</span></div>');
    }
    var partes = '<div class="pf-partes">' +
      parte('Evaluaciones del material', x.pesos.evaluaciones, p.notas.evaluaciones, ev.rendidas + ' de ' + ev.asignadas + ' rendidas · ' + ev.certificados + ' certificados' + (cerrada && ev.rendidas < ev.asignadas ? ' · lo no rendido contó 1,0' : '')) +
      parte('Tareas', x.pesos.tareas, p.notas.tareas, (p.tareas || []).filter(function (t) { return t.nota !== null; }).length + ' de ' + (p.tareas || []).length + ' calificadas') +
      parte('Evaluación de la encargada', x.pesos.encargada, p.notas.encargada, p.notas.encargada === null ? (a.ve_todo ? 'Faltan criterios' : 'Se ve al cerrar la práctica') : '5 criterios') +
      '</div>';
    var datos = [pr.institucion, pr.carrera].filter(Boolean).join(' · ') || 'Sin institución registrada';
    var periodo = pr.fecha_inicio || pr.fecha_termino ? fecha(pr.fecha_inicio) + ' → ' + fecha(pr.fecha_termino) : 'Sin fechas';
    var botones = '';
    if (a.evalua && !cerrada) {
      botones += U.boton({ texto: 'Datos y evaluación', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-pf-datos', datos: { email: p.email } }) +
        U.boton({ texto: 'Nueva tarea', icono: 'mas', variante: 'fantasma', sm: true, clase: 'js-pf-tarea-nueva', datos: { email: p.email } }) +
        U.boton({ texto: 'Cerrar práctica', icono: 'check', variante: 'primario', sm: true, clase: 'js-pf-cerrar', datos: { email: p.email } });
    }
    if (a.administra && cerrada) botones += U.boton({ texto: 'Reabrir', icono: 'tendencia', variante: 'fantasma', sm: true, clase: 'js-pf-reabrir', datos: { email: p.email } });
    var cuerpo = '<div class="pf-cab"><div><div class="pf-nombre">' + U.esc(p.nombre) + (cerrada ? ' ' + U.chip({ texto: 'Cerrada', tono: 'neutro' }) : '') + '</div>' +
      '<div class="sx2-tenue pf-meta">' + U.esc(datos) + ' · ' + periodo + (pr.tutor_email ? ' · tutora ' + U.esc(pr.tutor_email.split('@')[0]) : '') +
      ' · inducción ' + p.induccion.pct + ' %</div></div>' + notaTxt + '</div>' + partes +
      (cerrada && pr.comentario ? '<p class="pf-comentario"><strong>Comentario de la encargada:</strong> ' + U.esc(pr.comentario) + '</p>' : '') +
      tareasHtml(p, x, cerrada) + evaluacionesHtml(p) +
      (botones ? '<div class="pf-botones">' + botones + '</div>' : '');
    return U.card({ i: i, cuerpo: '<div class="pf-ficha" data-pf="' + U.esc(p.email) + '">' + cuerpo + '</div>' });
  }
  function parte(titulo, peso, n, detalle) {
    return '<div class="pf-parte"><span class="pf-parte__t">' + U.esc(titulo) + ' <span class="sx2-tenue">' + pct(peso) + '</span></span>' +
      '<span class="pf-parte__n pf-nota--' + tonoNota(n) + '">' + nota(n) + '</span><span class="sx2-tenue pf-parte__d">' + U.esc(detalle) + '</span></div>';
  }
  function tareasHtml(p, x, cerrada) {
    var a = x.acceso || {};
    var ts = p.tareas || [];
    if (!ts.length) return '<p class="sx2-tenue pf-sin">Sin tareas todavía.</p>';
    return '<table class="bb-tabla pf-tareas"><thead><tr><th>Tarea</th><th>Plazo</th><th>Estado</th><th>Nota</th><th></th></tr></thead><tbody>' + ts.map(function (t) {
      var e = ESTADO_TAREA[t.estado] || [t.estado, 'neutro'];
      var accion = '';
      if (!cerrada && a.evalua) accion = U.boton({ texto: t.estado === 'REVISADA' ? 'Editar' : 'Calificar', variante: 'fantasma', sm: true, clase: 'js-pf-tarea', datos: { email: p.email, tarea: t.tarea_id } });
      else if (!cerrada && !a.ve_todo && t.estado !== 'REVISADA') accion = U.boton({ texto: t.estado === 'ENTREGADA' ? 'Editar entrega' : 'Entregar', variante: 'primario', sm: true, clase: 'js-pf-entregar', datos: { email: p.email, tarea: t.tarea_id } });
      var vencida = t.estado === 'PENDIENTE' && t.fecha_limite && t.fecha_limite < new Date().toISOString().slice(0, 10);
      return '<tr><td><strong>' + U.esc(t.titulo) + '</strong>' + (t.detalle ? '<div class="sx2-tenue pf-det">' + U.esc(t.detalle) + '</div>' : '') +
        (t.entrega ? '<div class="pf-det">Entrega: ' + U.esc(t.entrega) + '</div>' : '') + (t.comentario ? '<div class="pf-det sx2-tenue">Comentario: ' + U.esc(t.comentario) + '</div>' : '') + '</td>' +
        '<td' + (vencida ? ' class="pf-vencida"' : '') + '>' + fecha(t.fecha_limite) + '</td><td>' + U.chip({ texto: e[0], tono: e[1] }) + '</td>' +
        '<td><strong>' + nota(t.nota) + '</strong></td><td class="pf-acc">' + accion + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function evaluacionesHtml(p) {
    var ev = p.evaluaciones;
    if (!ev.asignadas) return '';
    var abierto = !!abierta_[p.email];
    var h = '<button type="button" class="pf-desplegar js-pf-evs" data-email="' + U.esc(p.email) + '">' + (abierto ? '▾' : '▸') +
      ' Evaluaciones del material (' + ev.rendidas + ' de ' + ev.asignadas + ')</button>';
    if (!abierto) return h;
    return h + '<table class="bb-tabla pf-evs"><thead><tr><th>Video</th><th>Intentos</th><th>Mejor %</th><th>Nota</th><th>Certificado</th></tr></thead><tbody>' +
      ev.detalle.map(function (e) {
        return '<tr><td><span class="sx2-tenue">' + U.esc(e.codigo) + '</span> ' + U.esc(e.titulo) + '</td><td>' + e.intentos + '</td><td>' +
          (e.rendida ? e.mejor_pct + ' %' : '—') + '</td><td><strong>' + (e.rendida ? nota(e.nota) : 'Sin rendir') + '</strong></td><td>' + (e.certificado ? '✓' : '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (ev.rendidas < ev.asignadas ? '<p class="sx2-tenue pf-det">Al cerrar la práctica, lo que no se rindió cuenta con 1,0.</p>' : '');
  }
  function equipoCard(eq) {
    var filas = eq.map(function (e) {
      return '<tr><td><strong>' + U.esc(e.nombre) + '</strong> <span class="sx2-tenue">' + U.esc(e.rol === 'ENCARGADA' ? 'Encargada' : 'Apoyo') + '</span></td>' +
        '<td>' + e.induccion.vistos + ' de ' + e.induccion.total + ' (' + e.induccion.pct + ' %)</td>' +
        '<td>' + e.evaluaciones.rendidas + ' de ' + e.evaluaciones.asignadas + '</td><td>' + e.evaluaciones.certificados + '</td></tr>';
    }).join('');
    return U.card({ titulo: 'Inducción del equipo', icono: 'medalla', accion: { texto: 'Rutas y sesiones de cada uno', clase: 'js-bb-ir', datos: { vista: 'equipoform' } }, cuerpo: '<p class="sx2-tenue" style="margin:0 0 8px">Inducción obligatoria y evaluaciones del material de cada persona del departamento.</p>' +
      '<table class="bb-tabla"><thead><tr><th>Persona</th><th>Inducción</th><th>Evaluaciones rendidas</th><th>Certificados</th></tr></thead><tbody>' + filas + '</tbody></table>' });
  }

  // --- Formularios ---------------------------------------------------------------------------
  function datosForm(p) {
    var x = d();
    var pr = p.practica;
    var crit = (x.criterios || []).map(function (c) {
      var v = pr.criterios && pr.criterios[c.id] !== undefined ? String(pr.criterios[c.id]).replace('.', ',') : '';
      return U.campo(c.nombre, '<input class="sx2-input pf-crit" name="c_' + c.id + '" inputmode="decimal" placeholder="1 a 7" value="' + U.esc(v) + '" />');
    }).join('');
    var equipo = '';
    U.formulario({
      titulo: 'Práctica de ' + p.nombre, ancho: true,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">La practicante ve los criterios y el comentario recién cuando cierras la práctica.</span>',
      campos: U.campo('Institución', '<input class="sx2-input" name="institucion" maxlength="160" value="' + U.esc(pr.institucion) + '" />') +
        U.campo('Carrera', '<input class="sx2-input" name="carrera" maxlength="160" value="' + U.esc(pr.carrera) + '" />') +
        '<div class="pf-dos">' + U.campo('Inicio', '<input class="sx2-input" type="date" name="fecha_inicio" value="' + U.esc(pr.fecha_inicio) + '" />') +
        U.campo('Término', '<input class="sx2-input" type="date" name="fecha_termino" value="' + U.esc(pr.fecha_termino) + '" />') + '</div>' +
        U.campo('Tutora (correo)', '<input class="sx2-input" type="email" name="tutor_email" maxlength="160" value="' + U.esc(pr.tutor_email) + '" />', equipo) +
        '<p class="sx2-campo__et" style="margin-top:12px">Evaluación de la encargada (' + pct(x.pesos.encargada) + ' de la nota)</p>' + crit +
        U.campo('Comentario final', '<textarea class="sx2-input" name="comentario" rows="3" maxlength="2000">' + U.esc(pr.comentario) + '</textarea>'),
      boton: 'Guardar', aviso: 'Práctica guardada.',
      enviar: function (datos) {
        var criterios = {};
        (x.criterios || []).forEach(function (c) { var v = datos['c_' + c.id]; if (v) criterios[c.id] = v; });
        return ctx_.api('guardarPracticaPlataformas', { email: p.email, institucion: datos.institucion, carrera: datos.carrera, fecha_inicio: datos.fecha_inicio,
          fecha_termino: datos.fecha_termino, tutor_email: datos.tutor_email, comentario: datos.comentario, criterios: criterios });
      },
      listo: function () { ctx_.recargar(); }
    });
  }
  function tareaForm(p, t) {
    var nueva = !t;
    t = t || {};
    U.formulario({
      titulo: nueva ? 'Nueva tarea para ' + p.nombre : t.titulo,
      subtitulo: nueva ? '' : '<span class="sx2-tenue" style="font-size:.8125rem">' + (ESTADO_TAREA[t.estado] || [t.estado])[0] + (t.entregada_en ? ' · entregada el ' + fecha(t.entregada_en) : '') + '</span>',
      campos: U.campo('Tarea', '<input class="sx2-input" name="titulo" maxlength="200" required value="' + U.esc(t.titulo || '') + '" />') +
        U.campo('Detalle', '<textarea class="sx2-input" name="detalle" rows="2" maxlength="2000">' + U.esc(t.detalle || '') + '</textarea>') +
        U.campo('Plazo', '<input class="sx2-input" type="date" name="fecha_limite" value="' + U.esc(t.fecha_limite || '') + '" />') +
        (t.entrega ? '<div class="pf-entrega"><span class="sx2-campo__et">Lo que entregó</span><p>' + U.esc(t.entrega) + '</p></div>' : '') +
        (nueva ? '' : U.campo('Nota (1 a 7)', '<input class="sx2-input" name="nota" inputmode="decimal" placeholder="Vacío = sin calificar" value="' + (t.nota === null || t.nota === undefined ? '' : String(t.nota).replace('.', ',')) + '" />') +
          U.campo('Comentario', '<textarea class="sx2-input" name="comentario" rows="2" maxlength="1000">' + U.esc(t.comentario || '') + '</textarea>') +
          '<p><button type="button" class="pf-eliminar js-pf-eliminar">Eliminar esta tarea</button></p>'),
      boton: nueva ? 'Agregar tarea' : 'Guardar', aviso: nueva ? 'Tarea agregada.' : 'Tarea guardada.',
      alMontar: function (form) {
        var b = form.querySelector('.js-pf-eliminar');
        if (!b) return;
        b.addEventListener('click', function () {
          if (!window.confirm('¿Eliminar la tarea «' + t.titulo + '»? Deja de contar en la nota.')) return;
          b.disabled = true;
          ctx_.api('guardarTareaPlataformas', { tarea_id: t.tarea_id, eliminar: true }).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; ctx_.aviso((r && r.message) || 'No se pudo eliminar.', 'error'); return; }
            var cerrar = form.closest('.sx2-drawer') && form.closest('.sx2-drawer').querySelector('.js-sx2-drawer-cerrar');
            if (cerrar) cerrar.click();
            ctx_.aviso('Tarea eliminada.');
            ctx_.recargar();
          });
        });
      },
      enviar: function (datos) {
        var envio = { titulo: datos.titulo, detalle: datos.detalle, fecha_limite: datos.fecha_limite };
        if (nueva) envio.email = p.email; else { envio.tarea_id = t.tarea_id; envio.nota = datos.nota; envio.comentario = datos.comentario; }
        return ctx_.api('guardarTareaPlataformas', envio);
      },
      listo: function () { ctx_.recargar(); }
    });
  }
  function entregarForm(p, t) {
    U.formulario({
      titulo: t.titulo,
      subtitulo: t.detalle ? '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(t.detalle) + '</span>' : '',
      campos: U.campo('Qué hiciste', '<textarea class="sx2-input" name="entrega" rows="4" maxlength="1000" required placeholder="Cuéntale a la encargada lo que hiciste o pega el link del trabajo.">' + U.esc(t.entrega || '') + '</textarea>'),
      boton: 'Entregar', aviso: 'Tarea entregada. La encargada la va a revisar.',
      enviar: function (datos) {
        if (!datos.entrega) return Promise.resolve({ ok: false, message: 'Escribe qué hiciste.' });
        return ctx_.api('guardarTareaPlataformas', { tarea_id: t.tarea_id, entregar: true, entrega: datos.entrega });
      },
      listo: function () { ctx_.recargar(); }
    });
  }
  function cerrar(p, reabrir) {
    var msg = reabrir ? '¿Reabrir la práctica de ' + p.nombre + '? La nota deja de estar congelada.'
      : '¿Cerrar la práctica de ' + p.nombre + '? La nota queda congelada' + (p.evaluaciones.rendidas < p.evaluaciones.asignadas
        ? ' y las ' + (p.evaluaciones.asignadas - p.evaluaciones.rendidas) + ' evaluaciones sin rendir cuentan con 1,0' : '') +
        ((p.tareas || []).some(function (t) { return t.nota === null; }) ? '. Las tareas sin calificar no cuentan' : '') + '. La practicante verá tu evaluación y tu comentario.';
    if (!window.confirm(msg)) return;
    ctx_.api('cerrarPracticaPlataformas', { email: p.email, reabrir: !!reabrir }).then(function (r) {
      if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
      ctx_.aviso(reabrir ? 'Práctica reabierta.' : 'Práctica cerrada con nota ' + nota(r.data.nota) + (r.data.aprobado ? ' (aprobada).' : ' (reprobada).'));
      ctx_.recargar();
    });
  }

  // --- Eventos ------------------------------------------------------------------------------
  function click(ev) {
    var t = ev.target;
    var b = t.closest('.js-pf-datos, .js-pf-tarea-nueva, .js-pf-tarea, .js-pf-entregar, .js-pf-cerrar, .js-pf-reabrir, .js-pf-evs');
    if (!b) return false;
    var p = porEmail(b.getAttribute('data-email'));
    if (!p) return true;
    if (b.matches('.js-pf-evs')) { abierta_[p.email] = !abierta_[p.email]; ctx_.pintar(); return true; }
    if (b.matches('.js-pf-datos')) datosForm(p);
    else if (b.matches('.js-pf-tarea-nueva')) tareaForm(p, null);
    else if (b.matches('.js-pf-tarea')) { var ta = tareaDe(p, b.getAttribute('data-tarea')); if (ta) tareaForm(p, ta); }
    else if (b.matches('.js-pf-entregar')) { var te = tareaDe(p, b.getAttribute('data-tarea')); if (te) entregarForm(p, te); }
    else if (b.matches('.js-pf-cerrar')) cerrar(p, false);
    else if (b.matches('.js-pf-reabrir')) cerrar(p, true);
    return true;
  }

  window.SigsoPlatFormacion = {
    conectar: function (ctx) { ctx_ = ctx; },
    acciones: function () { return ''; },
    html: function (v, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 4);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      return vista(x);
    },
    click: click, cambio: function () { return false; }, entrada: function () { return false; }
  };
})();
