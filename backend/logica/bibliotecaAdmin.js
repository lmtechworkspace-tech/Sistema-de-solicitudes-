'use strict';
/**
 * bibliotecaAdmin.js — administrar la Biblioteca sin límites (27-12-2026).
 *
 *  Varios a la vez  mover de empresa o sección, cambiar el grupo, quién lo ve o el estado; poner primero.
 *  Papelera         lo quitado (material, personas, publicaciones, ideas, comentarios, empresas, mascotas)
 *                   se recupera o se borra para siempre. El archivo de Drive nunca se toca.
 *  Apartados        de qué trata cada sección o grupo, cuándo usarlo, qué cuidar y quién lo mantiene.
 *  Mascotas         editar las de partida o agregar otra.
 *  Guardados        lo que cada persona deja a mano para después (esto sí es de cualquier cuenta).
 */
const crypto = require('node:crypto');
const { agregarFila_, actualizarFilaPorId_, eliminarFilasPorId_ } = require('../db/sqliteRepo');
const { errorValidacion, errorForbidden } = require('./errores');
const P = require('./bibliotecaPresentaciones');
const C = require('./bibliotecaCentro'); // se llama en uso, no al cargar: los dos archivos se necesitan entre sí

const ahora_ = () => new Date().toISOString();
const activas_ = (db, hoja) => C.leer_(db, hoja).filter((x) => C.esVerdadero_(x.activa));
/** El mismo nombre corto que usa la pantalla en la ruta (#/biblioteca/empresa:gde:flyers:impresos). */
function grupoId_(g) { return String(g || 'Otros').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'otros'; }
/** Muchas filas de una vez: una sola escritura a disco y sin releer la tabla por cada una. */
function escribir_(db, hoja, col, cambios) {
  db.exec('BEGIN');
  try {
    cambios.forEach(([id, c]) => {
      const k = Object.keys(c);
      db.prepare('UPDATE "' + hoja + '" SET ' + k.map((x) => '"' + x + '" = ?').join(', ') + ' WHERE "' + col + '" = ?').run(...k.map((x) => JSON.stringify(c[x])), JSON.stringify(id));
    });
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}

// --- Varios materiales a la vez ----------------------------------------------------------
function cambiarPiezas(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const d = data || {}, ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
  if (!ids.size || ids.size > 1000) return errorValidacion('ids', 'Elige entre 1 y 1.000 materiales.');
  const todas = activas_(db, 'BIBLIOTECA_PIEZAS'), suyas = todas.filter((p) => ids.has(p.pieza_id));
  if (suyas.length !== ids.size) return errorValidacion('ids', 'Alguno de esos materiales ya no está. Actualiza la página.');
  const sello = { actualizado_por: ctx.email, actualizado_en: ahora_() };
  if (d.retirar) { escribir_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', suyas.map((p) => [p.pieza_id, Object.assign({ activa: false }, sello)])); return { cambiadas: suyas.length }; }
  if (d.primero) {
    const p = suyas[0], vecinas = todas.filter((x) => x.empresa_id === p.empresa_id && x.seccion === p.seccion);
    const min = Math.min(0, ...vecinas.map((x) => Number(x.orden) || 0));
    escribir_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', suyas.map((x, i) => [x.pieza_id, Object.assign({ orden: min - suyas.length + i }, sello)]));
    return { cambiadas: suyas.length };
  }
  const c = d.cambios || {}, fila = {}, empresas = C.empresas_(db);
  if (c.empresa_id) { if (!empresas.some((e) => e.empresa_id === c.empresa_id)) return errorValidacion('empresa_id', 'Elige la empresa.'); fila.empresa_id = c.empresa_id; }
  if (c.seccion) { if (!C.SECCIONES.some((s) => s[0] === c.seccion)) return errorValidacion('seccion', 'Elige la sección.'); fila.seccion = c.seccion; }
  if (c.grupo !== undefined && C.texto_(c.grupo, 80)) fila.grupo = C.texto_(c.grupo, 80);
  if (c.estado) { if (!C.ESTADOS.some((s) => s[0] === c.estado)) return errorValidacion('estado', 'Elige el estado.'); fila.estado = c.estado; }
  if (c.acceso) { if (!C.ACCESOS[c.acceso]) return errorValidacion('acceso', 'Elige quién lo ve.'); C.aplicarAcceso_(fila, c.acceso); }
  if (c.privado === true || c.privado === false) fila.privado = c.privado;
  if (c.detalle !== undefined) fila.detalle = C.texto_(c.detalle, 400);
  if (c.titulo !== undefined) {
    if (suyas.length !== 1) return errorValidacion('titulo', 'El nombre se cambia de a un material.');
    fila.titulo = C.texto_(c.titulo, 160); if (!fila.titulo) return errorValidacion('titulo', 'Escribe el nombre.');
  }
  if (!Object.keys(fila).length && c.rama === undefined) return errorValidacion('cambios', 'Elige qué cambiar.');
  const ramasDe = (id) => (empresas.find((e) => e.empresa_id === id) || { ramas: [] }).ramas.map((r) => r.id);
  if (c.rama && suyas.some((p) => ramasDe(fila.empresa_id || p.empresa_id).indexOf(c.rama) === -1)) return errorValidacion('rama', 'Esa versión no existe en todas las empresas elegidas.');
  escribir_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', suyas.map((p) => {
    const rama = c.rama !== undefined ? c.rama : p.rama || '';
    return [p.pieza_id, Object.assign({}, fila, { rama: ramasDe(fila.empresa_id || p.empresa_id).indexOf(rama) === -1 ? '' : rama }, sello)];
  }));
  return { cambiadas: suyas.length };
}

// --- Empresas ----------------------------------------------------------------------------
function retirarEmpresa(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const e = C.empresas_(db).find((x) => x.empresa_id === (data && data.empresa_id));
  if (!e) return errorValidacion('empresa_id', 'Esa empresa ya no está.');
  if (e.marca_video) return errorValidacion('empresa_id', e.nombre + ' tiene videos oficiales en la Biblioteca: no se puede quitar.');
  const n = activas_(db, 'BIBLIOTECA_PIEZAS').filter((p) => p.empresa_id === e.empresa_id).length, g = activas_(db, 'BIBLIOTECA_CONTACTOS').filter((p) => p.empresa_id === e.empresa_id).length;
  if (n || g) return errorValidacion('empresa_id', 'Todavía tiene ' + [n ? n + (n === 1 ? ' material' : ' materiales') : '', g ? g + (g === 1 ? ' contacto' : ' contactos') : ''].filter(Boolean).join(' y ') + '. Muévelos o quítalos primero.');
  const fila = { nombre: e.nombre, descripcion: e.descripcion, grupo: e.grupo, logo: e.logo, color: e.color, ramas: JSON.stringify(e.ramas.map((r) => [r.id, r.nombre])), redes: JSON.stringify(e.redes), presentacion: JSON.stringify(e.pres),
    activa: false, actualizado_por: ctx.email, actualizado_en: ahora_() };
  if (!actualizarFilaPorId_(db, 'BIBLIOTECA_EMPRESAS', 'empresa_id', e.empresa_id, fila)) agregarFila_(db, 'BIBLIOTECA_EMPRESAS', Object.assign({ empresa_id: e.empresa_id }, fila));
  return { retirada: true };
}

// --- La información de cada apartado -------------------------------------------------------
const CAMPOS_INFO = ['de_que', 'cuando', 'cuidado', 'responsable'];
/** Lo de partida más lo editado. Con «piezas», solo lo de los apartados que esa cuenta puede ver. */
function info_(db, piezas) {
  const r = {};
  Object.keys(P.INFO).forEach((k) => { r[k] = Object.assign({}, P.INFO[k]); });
  const ve = piezas && new Set(piezas.reduce((l, p) => l.concat(['emp:' + p.e + ':' + p.s, 'gru:' + p.e + ':' + p.s + ':' + grupoId_(p.g)]), []));
  C.leer_(db, 'BIBLIOTECA_APARTADOS').forEach((f) => {
    if (ve && /^(emp|gru):/.test(f.apartado_id) && !ve.has(f.apartado_id)) return;
    r[f.apartado_id] = {}; CAMPOS_INFO.forEach((c) => { if (f[c]) r[f.apartado_id][c] = f[c]; });
  });
  return r;
}
function guardarApartado(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const d = data || {}, k = C.texto_(d.apartado_id, 220).split(':');
  const sec = (s) => C.SECCIONES.some((x) => x[0] === s), emp = (e) => C.empresas_(db).some((x) => x.empresa_id === e);
  const vale = (k[0] === 'area' && k.length === 2 && P.INFO['area:' + k[1]]) || (k[0] === 'sec' && k.length === 2 && sec(k[1])) || (k[0] === 'emp' && k.length === 3 && emp(k[1]) && sec(k[2])) || (k[0] === 'gru' && k.length === 4 && emp(k[1]) && sec(k[2]) && /^[a-z0-9-]+$/.test(k[3]));
  if (!vale) return errorValidacion('apartado_id', 'Ese apartado no existe.');
  let id = k.join(':'), renombradas = 0;
  const nombre = C.texto_(d.nombre, 80);
  if (k[0] === 'gru' && nombre) {
    const suyas = activas_(db, 'BIBLIOTECA_PIEZAS').filter((p) => p.empresa_id === k[1] && p.seccion === k[2] && grupoId_(p.grupo) === k[3] && p.grupo !== nombre);
    if (suyas.length) escribir_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', suyas.map((p) => [p.pieza_id, { grupo: nombre, actualizado_por: ctx.email, actualizado_en: ahora_() }]));
    renombradas = suyas.length;
    if (grupoId_(nombre) !== k[3]) eliminarFilasPorId_(db, 'BIBLIOTECA_APARTADOS', 'apartado_id', id);
    id = 'gru:' + k[1] + ':' + k[2] + ':' + grupoId_(nombre);
  }
  const fila = { actualizado_por: ctx.email, actualizado_en: ahora_() };
  CAMPOS_INFO.forEach((c) => { fila[c] = C.texto_(d[c], c === 'responsable' ? 120 : 400); });
  // Todo vacío: vuelve a mostrarse la información general.
  if (!CAMPOS_INFO.some((c) => fila[c])) eliminarFilasPorId_(db, 'BIBLIOTECA_APARTADOS', 'apartado_id', id);
  else if (!actualizarFilaPorId_(db, 'BIBLIOTECA_APARTADOS', 'apartado_id', id, fila)) agregarFila_(db, 'BIBLIOTECA_APARTADOS', Object.assign({ apartado_id: id }, fila));
  return { apartado_id: id, renombradas };
}

// --- Mascotas --------------------------------------------------------------------------------
function guardarMascota(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const d = data || {}, hay = C.mascotas_(db), antes = d.mascota_id ? hay.find((m) => m.id === d.mascota_id) : null;
  if (d.mascota_id && !antes) return errorValidacion('mascota_id', 'Esa mascota ya no está.');
  const sello = { actualizado_por: ctx.email, actualizado_en: ahora_() };
  let id = antes ? antes.id : '', fila;
  if (d.retirar) {
    if (!antes) return errorValidacion('mascota_id', 'Esa mascota ya no está.');
    fila = { nombre: antes.nombre, que: antes.que, descripcion: antes.descripcion, imagen: antes.imagen, color: antes.color, empresas: JSON.stringify(antes.empresas), redes: JSON.stringify(antes.redes), activa: false };
  } else {
    const nombre = C.texto_(d.nombre, 60), imagen = C.imagenLink_(d.imagen, true);
    if (!nombre) return errorValidacion('nombre', 'Escribe el nombre de la mascota.');
    if (!imagen) return errorValidacion('imagen', 'Pega el link de una imagen que esté en Drive.');
    if (!antes) { id = C.slug_(nombre); if (!id || C.leer_(db, 'BIBLIOTECA_MASCOTAS').some((m) => m.mascota_id === id) || hay.some((m) => m.id === id)) return errorValidacion('nombre', 'Ya hay una mascota con ese nombre (revisa también la papelera).'); }
    const empresas = C.empresas_(db).map((e) => e.empresa_id), redes = [];
    for (const r of ['instagram', 'tiktok']) { const v = C.texto_(d[r], 600); if (v && !C.link_(v)) return errorValidacion(r, 'El link debe empezar con https://'); if (v) redes.push({ red: r, url: v }); }
    fila = { nombre, que: C.texto_(d.que, 80), descripcion: C.texto_(d.descripcion, 400), imagen, color: /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color.toLowerCase() : antes ? antes.color : '#4a5568',
      empresas: JSON.stringify((Array.isArray(d.empresas) ? d.empresas : []).filter((e) => empresas.indexOf(e) !== -1)), redes: JSON.stringify(redes), activa: true };
  }
  Object.assign(fila, sello);
  if (!actualizarFilaPorId_(db, 'BIBLIOTECA_MASCOTAS', 'mascota_id', id, fila)) agregarFila_(db, 'BIBLIOTECA_MASCOTAS', Object.assign({ mascota_id: id }, fila));
  return { mascota_id: id };
}

// --- Papelera ----------------------------------------------------------------------------------
const TIPOS = {
  pieza: ['BIBLIOTECA_PIEZAS', 'pieza_id', 'Material', 'titulo'], contacto: ['BIBLIOTECA_CONTACTOS', 'contacto_id', 'Persona', 'nombre'], publicacion: ['BIBLIOTECA_PUBLICACIONES', 'publicacion_id', 'Publicación', 'titulo'],
  idea: ['BIBLIOTECA_IDEAS', 'idea_id', 'Idea', 'titulo'], comentario: ['BIBLIOTECA_COMENTARIOS', 'comentario_id', 'Comentario', 'texto'], empresa: ['BIBLIOTECA_EMPRESAS', 'empresa_id', 'Empresa', 'nombre'], mascota: ['BIBLIOTECA_MASCOTAS', 'mascota_id', 'Mascota', 'nombre']
};
/** Lo que volvería a aparecer solo si se borrara su fila: se queda oculto en la papelera. */
function fija_(db, tipo, f) {
  if (tipo === 'empresa') return C.EMPRESAS_BASE.some((e) => e.empresa_id === f.empresa_id);
  if (tipo === 'mascota') return P.MASCOTAS.some((m) => m.id === f.mascota_id);
  if (tipo !== 'contacto') return false;
  const correo = String(f.correo || '').toLowerCase(), n = grupoId_(f.nombre);
  return /^sigso:/.test(f.clave || '') || activas_(db, 'DIRECTORIO_PERSONAS').some((p) => grupoId_(p.nombre) === n || (correo && C.json_(p.emails, []).some((c) => String(c).toLowerCase() === correo)));
}
function getPapelera(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const items = [];
  Object.keys(TIPOS).forEach((t) => {
    const [hoja, col, , campo] = TIPOS[t];
    C.leer_(db, hoja).filter((f) => !C.esVerdadero_(f.activa)).forEach((f) => items.push({ tipo: t, id: f[col], titulo: String(f[campo] || '').slice(0, 160), empresa_id: t === 'empresa' ? '' : f.empresa_id || '', detalle: f.cargo || (t === 'pieza' ? f.grupo : '') || '', cuando: f.actualizado_en || f.fecha || '', quien: f.actualizado_por || '', fija: fija_(db, t, f) }));
  });
  const nombres = {}; try { const x = require('./directorioPersonas').fichas(db, [...new Set(items.map((i) => i.quien).filter(Boolean))]); Object.keys(x).forEach((k) => { nombres[k] = x[k].nombre; }); } catch (e) { /* se muestra el correo */ }
  items.forEach((i) => { i.quien = nombres[String(i.quien).toLowerCase()] || i.quien; });
  return { items: items.sort((a, b) => String(b.cuando).localeCompare(String(a.cuando))), tipos: Object.keys(TIPOS).map((t) => [t, TIPOS[t][2]]) };
}
function enPapelera_(db, d) {
  const t = Object.prototype.hasOwnProperty.call(TIPOS, d && d.tipo) ? TIPOS[d.tipo] : null;
  const f = t && C.leer_(db, t[0]).find((x) => x[t[1]] === d.id && !C.esVerdadero_(x.activa));
  return f ? { t, f } : null;
}
function restaurar(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const x = enPapelera_(db, data);
  if (!x) return errorValidacion('id', 'Eso ya no está en la papelera.');
  const { t, f } = x;
  if (f.empresa_id && data.tipo !== 'empresa' && !C.empresas_(db).some((e) => e.empresa_id === f.empresa_id)) return errorValidacion('empresa_id', 'Su empresa también se quitó: recupérala primero.');
  if (data.tipo === 'pieza') { const r = activas_(db, 'BIBLIOTECA_PIEZAS').find((p) => p.link === f.link); if (r) return errorValidacion('link', 'Ese link ya está en la Biblioteca como «' + r.titulo + '».'); }
  const sello = data.tipo === 'comentario' ? {} : { actualizado_en: ahora_() };
  if (data.tipo !== 'comentario' && data.tipo !== 'idea') sello.actualizado_por = ctx.email;
  actualizarFilaPorId_(db, t[0], t[1], data.id, Object.assign({ activa: true }, sello));
  return { restaurado: true };
}
/** Borra la fila para siempre. Solo lo que ya está en la papelera; el archivo en Drive sigue igual. */
function eliminar(db, data, ctx) {
  const no = C.soloAdmin_(db, ctx); if (no) return no;
  const x = enPapelera_(db, data);
  if (!x) return errorValidacion('id', 'Eso ya no está en la papelera.');
  if (fija_(db, data.tipo, x.f)) return errorValidacion('id', data.tipo === 'contacto' ? 'Está en el directorio de SIGSO: si se borra de aquí, volvería a aparecer. Déjalo en la papelera.' : 'Viene con la Biblioteca: se queda oculta en la papelera.');
  if (data.tipo === 'empresa' && ['BIBLIOTECA_PIEZAS', 'BIBLIOTECA_CONTACTOS'].some((h) => C.leer_(db, h).some((p) => p.empresa_id === data.id))) return errorValidacion('id', 'Todavía hay cosas de esta empresa en la papelera. Bórralas primero.');
  eliminarFilasPorId_(db, x.t[0], x.t[1], data.id);
  return { eliminado: true };
}

// --- Guardados de cada persona --------------------------------------------------------------------
function guardados_(db, yo) { return C.leer_(db, 'BIBLIOTECA_GUARDADOS').filter((g) => yo.correos.has(String(g.usuario_email).toLowerCase())).map((g) => g.pieza_id); }
function marcarGuardado(db, data, ctx) {
  if (!ctx || !ctx.email) return errorForbidden('Ingresa a SIGSO para usar la biblioteca.');
  const id = C.texto_(data && data.pieza_id, 90), yo = C.perfil_(db, ctx);
  const suyos = C.leer_(db, 'BIBLIOTECA_GUARDADOS').filter((g) => yo.correos.has(String(g.usuario_email).toLowerCase())), ya = suyos.filter((g) => g.pieza_id === id);
  if (ya.length) { ya.forEach((g) => eliminarFilasPorId_(db, 'BIBLIOTECA_GUARDADOS', 'guardado_id', g.guardado_id)); return { guardado: false }; }
  const p = /^v:[\w-]+$/.test(id) ? null : activas_(db, 'BIBLIOTECA_PIEZAS').find((x) => x.pieza_id === id);
  if (!/^v:[\w-]+$/.test(id) && !(p && C.puedeVer_(p, yo))) return errorValidacion('pieza_id', 'Ese material ya no está en la Biblioteca.');
  if (suyos.length >= 500) return errorValidacion('pieza_id', 'Ya tienes 500 guardados. Quita alguno antes de agregar otro.');
  agregarFila_(db, 'BIBLIOTECA_GUARDADOS', { guardado_id: crypto.randomUUID(), usuario_email: String(ctx.email).toLowerCase(), pieza_id: id, fecha: ahora_() });
  return { guardado: true };
}

// --- Lo más usado ----------------------------------------------------------------------------------
/** Veces que se abrió cada material en este mes y los dos anteriores. */
function usos_(db) {
  const hoy = C.hoy_(), d = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 3, 1)).toISOString().slice(0, 7), r = {};
  C.leer_(db, 'BIBLIOTECA_USOS').forEach((u) => { if (u.mes >= d) r[u.pieza_id] = (r[u.pieza_id] || 0) + (Number(u.veces) || 0); });
  return r;
}
function registrarUso(db, data, ctx) {
  if (!ctx || !ctx.email) return errorForbidden('Ingresa a SIGSO para usar la biblioteca.');
  const yo = C.perfil_(db, ctx), p = activas_(db, 'BIBLIOTECA_PIEZAS').find((x) => x.pieza_id === (data && data.pieza_id));
  if (!p || !C.puedeVer_(p, yo)) return errorValidacion('pieza_id', 'Ese material ya no está en la Biblioteca.');
  if (yo.administra) return { contado: false }; // ordenar la Biblioteca no es usarla
  const mes = C.hoy_().slice(0, 7), id = p.pieza_id + ':' + mes, antes = C.leer_(db, 'BIBLIOTECA_USOS').find((u) => u.uso_id === id);
  if (antes) actualizarFilaPorId_(db, 'BIBLIOTECA_USOS', 'uso_id', id, { veces: (Number(antes.veces) || 0) + 1 });
  else agregarFila_(db, 'BIBLIOTECA_USOS', { uso_id: id, pieza_id: p.pieza_id, mes, veces: 1 });
  return { contado: true };
}

Object.assign(module.exports, { usos_, registrarUso, info_, guardados_, cambiarPiezas, retirarEmpresa, guardarApartado, guardarMascota, getPapelera, restaurar, eliminar, marcarGuardado });
