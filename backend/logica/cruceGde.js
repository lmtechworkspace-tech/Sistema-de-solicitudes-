'use strict';

/**
 * cruceGde.js — compara la planilla de una empresa con el listado de personal que se baja de GDE (24-12-2026).
 *
 * Solo reglas: no toca la base. Lo usa migracionTrabajadores.js, que guarda el resultado.
 *   leerListado_  texto con tabulaciones (pegado o sacado del Excel) → contratos.
 *   cruzar_       filas de la planilla + contratos → qué coincide, qué difiere, quién falta y quién sobra.
 *
 * Cada persona puede tener varios contratos en GDE: se compara contrato con contrato. Se busca por RUT y, si no
 * aparece, por nombre, porque un RUT mal escrito hacía crear la ficha dos veces. Solo se compara lo que el listado
 * trae: lo demás queda «No viene en el listado», nunca «Coincide».
 */

const EST = [['ACTIVO', 'Activo'], ['FINIQUITADO', 'Finiquitado'], ['SIN_INGRESO', 'Sin ingreso'], ['POSTERGADO', 'Postergado'], ['TRASLADO_PENDIENTE', 'Traslado pendiente de firma'], ['TRASLADO', 'Traslado']];
const COLUMNAS_GDE = [['rut', 'RUT'], ['nom', 'Nombre'], ['est', 'Estado'], ['cc', 'Centro de costo'], ['con', 'Fecha de contrato'], ['ter', 'Fecha de término'], ['cau', 'Causal'], ['car', 'Cargo'], ['su', 'Sueldo']];
const VIGENTES = ['ACTIVO', 'POSTERGADO', 'TRASLADO_PENDIENTE'];

function norm_(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function iso_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function estado_(x) {
  const s = norm_(x);
  if (/posterga/.test(s)) return 'POSTERGADO';
  if (/traslad/.test(s)) return /pend|firma/.test(s) ? 'TRASLADO_PENDIENTE' : 'TRASLADO';
  if (/sin ingreso/.test(s)) return 'SIN_INGRESO';
  if (/finiquit/.test(s)) return 'FINIQUITADO';
  if (/^activ/.test(s)) return 'ACTIVO';
  return '';
}
function nombreEst_(k) { const x = EST.find((y) => y[0] === k); return x ? x[1] : ''; }
/** «Art. 159 N° 1», «159-1» y «1591» son la misma causal. */
function causal_(x) { const m = String(x || '').match(/(1[56]\d)(?:[\s.,-]*(?:n(?:umero|um|ro)?[°º.]*)?[\s.-]*(\d)(?!\d))?/i); return m ? m[1] + (m[2] ? '-' + m[2] : '') : ''; }
/** dd-mm-aaaa, aaaa-mm-dd o el número de serie de Excel. */
function fecha_(x) {
  const s = String(x === null || x === undefined ? '' : x).trim();
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(\s.*)?$/), iso = '';
  if (m) iso = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  else if ((m = s.match(/^(\d{4}-\d{2}-\d{2})/))) iso = m[1];
  else if (/^\d{5}(\.\d+)?$/.test(s)) iso = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10);
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : '';
}

const CAB = [
  ['dv', /^(dv|d v|digito|digito verificador)$/],
  ['rut', /^(rut|run|r u t)( del?)?( trabajador| empleado| personal)?$/],
  ['cau', /causal|articulo/],
  ['est', /^(estado|situacion)( (del )?(trabajador|personal|contrato|actual))?$/],
  ['cc', /centro|obra|^c ?costos?$/],
  ['ter', /termino|finiquito|egreso|salida|vencimiento|plazo/],
  ['con', /fecha.*(contrato|ingreso|inicio)|^(contrato|ingreso|inicio)$/],
  ['car', /^cargo/], ['su', /sueldo/],
  ['a1', /paterno|^(1er|primer) apellido$/], ['a2', /materno|^(2do|segundo) apellido$/], ['ap', /^apellidos?$/],
  ['nom', /^(nombres?|trabajador|personal|empleado)$|^nombre (completo|(del )?(trabajador|empleado|personal))$|^(nombres? y apellidos?|apellidos? y nombres?)$/]
];
function partir_(x) { const s = String(x || '').replace(/[^0-9kK]/g, '').toUpperCase(); return { rut: s.slice(0, -1).replace(/^0+/, ''), dv: s.slice(-1) }; }

/** Google Sheets guarda los números como 553553.0 o 1.2345678E7: se dejan como se ven en la planilla. */
function celda_(s) {
  if (/^\d+\.0+$/.test(s)) return s.replace(/\.0+$/, '');
  if (/^\d(\.\d+)?E\+?\d{1,2}$/i.test(s)) { const n = Number(s); if (Number.isSafeInteger(n)) return String(n); }
  return s;
}
function leerListado_(txt) {
  const filas = String(txt || '').replace(/\r/g, '').split('\n').map((l) => l.split('\t').map((c) => celda_(c.trim().replace(/^"(.*)"$/, '$1').replace(/\s+/g, ' '))));
  let mapa = null, desde = 0;
  for (let i = 0; i < Math.min(filas.length, 20) && !mapa; i++) {
    const m = {};
    filas[i].forEach((c, j) => { const h = norm_(c), k = h && CAB.find(([id, re]) => m[id] === undefined && re.test(h)); if (k) m[k[0]] = j; });
    if (m.rut !== undefined && Object.keys(m).length >= 3) { mapa = m; desde = i + 1; }
  }
  if (!mapa) return { contratos: [], problemas: [], columnas: [], faltan: COLUMNAS_GDE.map((x) => x[1]), cols: [], cabecera: false };
  const cols = COLUMNAS_GDE.map((x) => x[0]).filter((k) => mapa[k] !== undefined);
  const contratos = [], problemas = [], vistos = new Set();
  filas.slice(desde).forEach((c) => {
    if (!c.some(Boolean)) return;
    const g = (k) => (mapa[k] === undefined ? '' : String(c[mapa[k]] || '').slice(0, 160));
    const nom = [g('nom'), g('ap'), g('a1'), g('a2')].filter(Boolean).join(' ');
    let r = partir_(g('rut'));
    if (mapa.dv !== undefined && g('dv') && !/-/.test(g('rut'))) r = { rut: g('rut').replace(/\D/g, '').replace(/^0+/, ''), dv: g('dv').toUpperCase() };
    if (!/^\d{5,9}$/.test(r.rut)) { if (nom || g('rut')) problemas.push((nom || g('rut')) + ': no trae un RUT que se entienda'); return; }
    const est = estado_(g('est')), ter = fecha_(g('ter')), k = { rut: r.rut, dv: r.dv, nom, est, cc: g('cc'), con: fecha_(g('con')), fq: '', fin: '', cau: causal_(g('cau')) || (est === 'FINIQUITADO' ? causal_(g('est')) : ''), car: g('car'), su: g('su').replace(/[^\d,]/g, '').split(',')[0] };
    if (est === 'FINIQUITADO' || est === 'TRASLADO') k.fq = ter; else k.fin = ter;
    const quien = nom || r.rut + '-' + r.dv;
    if (mapa.est !== undefined && !est) problemas.push(quien + ': estado que no se reconoce (' + (g('est') || 'vacío') + ')');
    if (g('con') && !k.con) problemas.push(quien + ': fecha de contrato que no se entiende (' + g('con') + ')');
    const clave = JSON.stringify(k);
    if (vistos.has(clave)) return;
    vistos.add(clave); contratos.push(k);
  });
  return { contratos, problemas, cols, cabecera: true, columnas: COLUMNAS_GDE.filter((x) => cols.includes(x[0])).map((x) => x[1]), faltan: COLUMNAS_GDE.filter((x) => !cols.includes(x[0])).map((x) => x[1]) };
}

function esperado_(p) { return iso_(p.fq) || /finiquit/i.test(p.fq || '') ? 'FINIQUITADO' : /sin ingreso/i.test(p.fq || '') ? 'SIN_INGRESO' : 'ACTIVO'; }
function palabras_(s) { return norm_(s).split(' ').filter((x) => x.length > 1); }
function mismoNombre_(a, b) {
  const x = palabras_(a), y = palabras_(b), c = x.length <= y.length ? x : y, l = new Set(c === x ? y : x);
  return c.length >= 3 && c.every((w) => l.has(w));
}
function nombreAjeno_(a, b) { const x = palabras_(a), y = new Set(palabras_(b)); return x.length > 0 && y.size > 0 && !x.some((w) => y.has(w)); }
function mismoCentro_(a, b, alias) { const x = norm_(a), y = norm_(b); return x === y || (alias || []).some(([p, q]) => norm_(p) === x && norm_(q) === y); }

function puntaje_(p, c, alias) {
  return (p.con && c.con === p.con ? 8 : 0) + (c.est && c.est === esperado_(p) ? 5 : 0) + (p.cc && mismoCentro_(p.cc, c.cc, alias) ? 4 : 0) + (iso_(p.fq) && c.fq === p.fq ? 3 : 0) + (VIGENTES.includes(c.est) ? 1 : 0) - (c.est === 'TRASLADO' ? 6 : 0);
}

/** Qué difiere entre una fila y su contrato, solo en las columnas que trae el listado. */
function diferencias_(p, c, cols, alias) {
  const d = [], hay = (k) => cols.includes(k), pon = (id, excel, gde) => d.push({ id, excel: excel || '', gde: gde || '' }), esp = esperado_(p);
  if (hay('nom') && nombreAjeno_([p.n, p.a1, p.a2].join(' '), c.nom)) pon('nombre', [p.n, p.a1, p.a2].filter(Boolean).join(' '), c.nom);
  if (hay('est') && c.est && c.est !== esp) pon('estado', nombreEst_(esp), nombreEst_(c.est));
  if (hay('con') && p.con && c.con !== p.con) pon('fecha', p.con, c.con);
  if (hay('cc') && p.cc && !mismoCentro_(p.cc, c.cc, alias)) pon('centro', p.cc, c.cc);
  if (esp === 'FINIQUITADO' && c.est === 'FINIQUITADO') {
    if (hay('ter') && iso_(p.fq) && c.fq !== p.fq) pon('finiquito', p.fq, c.fq);
    if (causal_(p.cau) && c.cau && causal_(p.cau) !== c.cau) pon('causal', causal_(p.cau), c.cau);
  }
  if (esp === 'ACTIVO' && c.est === 'ACTIVO' && iso_(p.fin) && c.fin && c.fin !== p.fin) pon('plazo', p.fin, c.fin);
  if (p.car && c.car && norm_(p.car) !== norm_(c.car)) pon('cargo', p.car, c.car);
  if (Number(p.su) > 0 && Number(c.su) > 0 && Number(p.su) !== Number(c.su)) pon('sueldo', p.su, c.su);
  return d;
}

const TIPO = ['estado', 'finiquito', 'causal', 'plazo'];
function chk_(p, dif, cols) {
  const mal = (ids) => dif.some((x) => ids.includes(x.id)), de = (ids, visto) => (mal(ids) ? 'DIFIERE' : visto ? 'OK' : 'SIN_VER'), hay = (k) => cols.includes(k);
  return { nombre: de(['nombre', 'rut'], hay('nom')), centro: de(['centro'], hay('cc') && !!p.cc), tipo: de(TIPO, hay('est')), fecha: de(['fecha'], hay('con') && !!p.con),
    sueldo: de(['sueldo'], hay('su') && !!p.su), cargo: de(['cargo'], hay('car') && !!p.car), afp: 'SIN_VER', cuenta: 'SIN_VER' };
}

/** Lo que corresponde hacer. Ante la duda se pregunta: nunca se propone finiquitar o cambiar un RUT sin respaldo. */
function sugerir_(p, r) {
  const quien = [p.n, p.a1, p.a2].filter(Boolean).join(' '), esp = esperado_(p), f = (x) => (iso_(x) ? x.split('-').reverse().join('-') : x), c = r.gde || {};
  const preg = (regla, asunto, texto, urgente) => ({ salida: 'PREGUNTA', gestiones: [], regla, asunto, texto, urgente: !!urgente });
  const hacer = (g, regla, instruccion) => ({ salida: 'GDE', gestiones: g, regla, hacer: instruccion });
  const dif = (id) => r.dif.find((x) => x.id === id);
  if (r.por === 'NOMBRE') return preg('Está en GDE con otro RUT. No crees otra ficha.', 'RUT distinto', quien + ' figura en GDE con el RUT ' + c.rut + '-' + c.dv + ' y en la planilla con ' + p.rut + '-' + p.dv + '. ¿Cuál es el correcto?');
  if (r.doble) return preg('Tiene dos fichas en GDE, con RUT distintos. No hagas cambios en ninguna.', 'Ficha doble', quien + ' tiene dos fichas en GDE: una con el RUT ' + p.rut + '-' + p.dv + ' y otra con ' + r.doble.rut + '-' + r.doble.dv + '. ¿Cuál es el RUT correcto y qué ficha vale?');
  if (r.r === 'NO_ESTA') {
    const falta = [!p.car && 'el cargo', !p.cc && 'el centro de costo', !iso_(p.con) && 'la fecha de contrato'].filter(Boolean);
    if (falta.length) return preg('No está en GDE y la planilla no trae ' + falta.join(', ') + '. No la ingreses ni lo inventes.', 'Datos para ingresar', 'Para ingresar a ' + quien + ' falta ' + falta.join(', ') + '. ¿Nos lo pueden enviar?');
    if (esp === 'FINIQUITADO' && !(iso_(p.fq) && causal_(p.cau))) return preg('No está en GDE y la planilla dice que terminó, sin fecha o causal.', 'Término sin datos', quien + ' no está en GDE y la planilla dice que terminó. ¿Con qué fecha y causal?');
    return hacer(esp === 'FINIQUITADO' ? ['INGRESAR', 'FINIQUITAR'] : ['INGRESAR'], 'No está en GDE por RUT ni por nombre. Si el Excel no trae AFP o salud, ingrésala con el dato provisorio y márcalo.', 'Ingresar con contrato del ' + f(p.con) + ' en ' + p.cc + ', cargo ' + p.car + '.' + (esp === 'FINIQUITADO' ? ' Después finiquitar el ' + f(p.fq) + ' por ' + causal_(p.cau) + '.' : ''));
  }
  if (r.r === 'FALTA_CONTRATO') {
    const act = r.otros.find((x) => VIGENTES.includes(x.est));
    if (act) return preg('En GDE tiene vigente otro contrato y este no está cargado.', 'Dos contratos', quien + ' tiene en GDE un contrato vigente del ' + f(act.con) + ' en ' + act.cc + '. La planilla trae uno del ' + f(p.con) + ' en ' + p.cc + '. ¿Se finiquita el anterior? ¿Con qué fecha y causal?');
    if (esp !== 'ACTIVO') return preg('En GDE hay otro contrato terminado, no este.', 'Contrato que no figura', 'El contrato de ' + quien + ' del ' + f(p.con) + ' en ' + p.cc + ' no figura en GDE. ¿Hay que cargarlo?');
    return hacer(['ACTIVAR'], 'Ya tuvo un contrato y terminó. No crees otra ficha: usa «Activar personal».', 'Activar con el contrato del ' + f(p.con) + ' en ' + p.cc + (p.car ? ', cargo ' + p.car : '') + '.');
  }
  if (dif('nombre')) return preg('El RUT es el mismo, pero en GDE pertenece a otro nombre.', 'RUT de otra persona', 'El RUT ' + p.rut + '-' + p.dv + ' figura en GDE a nombre de ' + c.nom + ' y en la planilla de ' + quien + '. ¿Cuál es el correcto?');
  if (dif('fecha') || dif('centro') || dif('finiquito') || dif('causal') || dif('plazo')) {
    const N = { fecha: 'fecha de contrato', centro: 'centro de costo', finiquito: 'fecha de finiquito', causal: 'causal', plazo: 'fin de plazo', estado: 'estado' };
    const l = r.dif.filter((x) => N[x.id]);
    return preg('Hay datos distintos. No los corrijas sin preguntar cuál vale.', 'Datos distintos', quien + ': ' + l.map((x) => N[x.id] + ' «' + (f(x.gde) || 'vacío') + '» en GDE y «' + f(x.excel) + '» en la planilla').join('; ') + '. ¿Cuál vale?');
  }
  if (dif('estado')) {
    if (c.est === 'POSTERGADO' || c.est === 'TRASLADO_PENDIENTE') return preg('En GDE falta completar la firma.', 'Firma pendiente', quien + ' figura en GDE como «' + nombreEst_(c.est) + '». ¿Completamos la firma o lo cambian ustedes?');
    if (c.est === 'ACTIVO' && esp === 'SIN_INGRESO') return hacer(['SIN_INGRESO'], 'La planilla dice «Sin ingreso» y en GDE está activa.', 'Marcar «Sin ingreso».');
    if (c.est === 'ACTIVO' && esp === 'FINIQUITADO') {
      if (iso_(p.fq) && iso_(c.con) && p.fq < c.con) return preg('El finiquito es anterior al contrato activo: puede ser de otro contrato. No la finiquites.', 'Finiquito de otro contrato', 'La planilla trae finiquito de ' + quien + ' el ' + f(p.fq) + ', pero su contrato en GDE empezó el ' + f(c.con) + '. ¿A cuál corresponde?');
      if (!iso_(p.fq) || !causal_(p.cau)) return preg('La planilla dice que terminó, pero falta la fecha o la causal.', 'Finiquito sin datos', quien + ' sigue activa en GDE y la planilla dice que terminó. ¿Con qué fecha y causal?');
      return hacer(['FINIQUITAR'], 'Es el mismo contrato y la planilla trae fecha y causal.', 'Finiquitar el ' + f(p.fq) + ' por ' + causal_(p.cau) + '.');
    }
    return preg('El estado no coincide.', 'Estado distinto', quien + ' figura «' + nombreEst_(c.est) + '» en GDE y «' + nombreEst_(esp) + '» en la planilla. ¿Cuál vale?');
  }
  if (r.dif.length) return hacer(['CORREGIR'], 'El contrato es el mismo. Revisa el dato antes de corregirlo.', 'Corregir ' + r.dif.map((x) => x.id + ' a «' + x.excel + '»').join(' y ') + '.');
  if (r.avisos.includes('VENCIDO')) return preg('El plazo venció y sigue activa: si continúa trabajando, puede pasar a indefinido.', 'Plazo vencido', 'El contrato de ' + quien + ' venció el ' + f(p.fin) + ' y sigue activo en GDE. ¿Se renovó, pasó a indefinido o terminó?', true);
  if (r.avisos.includes('RUT')) return preg('El RUT no es válido, aunque es igual en GDE y en la planilla.', 'RUT no válido', 'El RUT de ' + quien + ' (' + p.rut + '-' + p.dv + ') no es válido. ¿Cuál es el correcto?');
  if (r.avisos.includes('OTRO_VIGENTE')) { const o = r.otros.find((x) => VIGENTES.includes(x.est)); return preg('Coincide, pero en GDE tiene otro contrato vigente.', 'Dos contratos vigentes', quien + ' tiene en GDE otro contrato vigente, del ' + f(o.con) + ' en ' + o.cc + '. ¿Se finiquita? ¿Con qué fecha y causal?'); }
  return { salida: 'NADA', gestiones: [], regla: 'Coincide con GDE.' };
}

/** Una fila contra el contrato que le tocó. Se repite sin volver a pedir el listado si cambia la planilla o una obra equivalente. */
function evaluar_(p, b, o) {
  const c = b.gde, esp = esperado_(p), r = { por: b.por, gde: c, otros: b.otros || [], tiene: !!b.tiene, otro_vigente: !!b.otro_vigente, doble: b.doble || null, cols: b.cols, dif: [], avisos: [] };
  if (!c) r.r = b.tiene ? 'FALTA_CONTRATO' : esp === 'SIN_INGRESO' ? 'COINCIDE' : 'NO_ESTA';
  else {
    r.dif = diferencias_(p, c, b.cols, o.alias);
    if (b.por === 'NOMBRE') r.dif.unshift({ id: 'rut', excel: p.rut + '-' + p.dv, gde: c.rut + '-' + c.dv });
    r.r = r.dif.length ? 'DIFIERE' : 'COINCIDE';
  }
  r.est_gde = c ? (c.est === 'TRASLADO' ? 'OTRO_CONTRATO' : c.est) : b.tiene ? 'FALTA_CONTRATO' : 'NO_ESTA';
  if (c && c.est === 'ACTIVO' && esp === 'ACTIVO' && iso_(p.fin) && p.fin < o.hoy) r.avisos.push('VENCIDO');
  if (!o.rutOk(p.rut, p.dv)) r.avisos.push('RUT');
  if (r.doble) r.avisos.push('DOBLE_FICHA');
  if (r.otro_vigente) r.avisos.push('OTRO_VIGENTE');
  r.chk = c ? chk_(p, r.dif, b.cols) : null;
  r.sug = sugerir_(p, r);
  r.firma = JSON.stringify([r.r, r.dif.map((x) => [x.id, x.excel, x.gde]), r.avisos]);
  // Para dar una fila por buena sin abrir la ficha, el listado tiene que traer lo esencial.
  r.basta = r.r === 'COINCIDE' && !r.avisos.length && (!c || (['est', 'cc', 'con'].every((x) => b.cols.includes(x)) && !!p.con && !!p.cc && !!c.est));
  if (r.sug.salida === 'NADA' && !r.basta) r.sug.regla = 'Coincide lo que trae el listado. Falta mirar el resto en la ficha.';
  return r;
}

/**
 * filas: [{ fila_id, planilla }]. o: { cols, alias, hoy, rutOk }.
 * Devuelve { filas: { fila_id: resultado }, sobran: [persona], centros: [{ excel, gde, n }], resumen }.
 */
function cruzar_(filas, contratos, o) {
  const cols = o.cols, alias = o.alias || [], porRut = {}, usados = new Set(), res = {}, personas = {};
  contratos.forEach((c, i) => { (porRut[c.rut] = porRut[c.rut] || []).push(i); });
  const ruts = new Set(filas.map((f) => String(f.planilla.rut || '')));
  // Los contratos se reparten por parecido: con dos filas de la misma persona, cada una toma el suyo.
  const pares = [];
  filas.forEach((f, k) => (porRut[f.planilla.rut] || []).forEach((i) => pares.push([puntaje_(f.planilla, contratos[i], alias), k, i])));
  const toma = {};
  pares.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]).forEach(([, k, i]) => { if (toma[k] === undefined && !usados.has(i)) { const p = filas[k].planilla, c = contratos[i];
    // Es el mismo contrato si comparte la fecha o el centro. Si el listado no trae esos datos, vale el RUT.
    // Un contrato que terminó antes de que empezara el de la planilla es otro, aunque sea en la misma obra.
    if (c.fq && iso_(p.con) && c.fq < p.con) return;
    if ((cols.includes('con') && p.con && c.con === p.con) || (cols.includes('cc') && p.cc && mismoCentro_(p.cc, c.cc, alias)) || !(cols.includes('con') && p.con) && !(cols.includes('cc') && p.cc)) { toma[k] = i; usados.add(i); } } });
  const porNombre = new Set(), porNombreP = new Set();
  filas.forEach((f, k) => {
    const p = f.planilla, suyos = porRut[p.rut] || [], nombre = [p.n, p.a1, p.a2].filter(Boolean).join(' ');
    let i = toma[k], por = 'RUT';
    let doble = null;
    if (cols.includes('nom')) {
      const l = contratos.map((c, j) => j).filter((j) => !ruts.has(contratos[j].rut) && mismoNombre_(nombre, contratos[j].nom));
      if (l.length && suyos.length) doble = contratos[l[0]];
      else if (l.length && i === undefined && new Set(l.map((j) => contratos[j].rut)).size === 1) { i = l.sort((x, y) => puntaje_(p, contratos[y], alias) - puntaje_(p, contratos[x], alias))[0]; por = 'NOMBRE'; porNombre.add(contratos[i].rut); porNombreP.add(p.rut); }
    }
    const c = i === undefined ? null : contratos[i], rut = c ? c.rut : p.rut;
    const otros = (porRut[rut] || []).filter((j) => j !== i).map((j) => ({ est: contratos[j].est, con: contratos[j].con, cc: contratos[j].cc, fq: contratos[j].fq, cau: contratos[j].cau, j }));
    const r = evaluar_(p, { gde: c, por: c ? por : '', otros, tiene: suyos.length > 0, otro_vigente: !!c && otros.some((x) => VIGENTES.includes(x.est) && !usados.has(x.j)),
      doble: doble ? { rut: doble.rut, dv: doble.dv, est: doble.est, con: doble.con, cc: doble.cc } : null, cols }, { alias, hoy: o.hoy, rutOk: o.rutOk });
    otros.forEach((x) => { delete x.j; });
    res[f.fila_id] = r;
  });
  Object.keys(porRut).filter((x) => !ruts.has(x) && !porNombre.has(x)).forEach((x) => {
    const l = porRut[x].map((i) => contratos[i]), v = l.filter((c) => VIGENTES.includes(c.est));
    // Un mismo RUT con dos nombres son dos fichas: se informan por separado.
    const grupos = {}; l.forEach((c) => { const g = Object.keys(grupos).find((n) => !nombreAjeno_(n, c.nom)); (grupos[g === undefined ? c.nom : g] = grupos[g === undefined ? c.nom : g] || []).push(c); });
    Object.keys(grupos).forEach((n) => {
      const g = grupos[n], vig = g.filter((c) => v.includes(c)), orden = (vig.length ? vig : g).slice().sort((a, b) => (b.con || '').localeCompare(a.con || '')), c = orden[0];
      personas[x + '|' + n] = { rut: c.rut, dv: c.dv, nombre: c.nom, centro: c.cc, est: c.est, con: c.con, fq: c.fq, cau: c.cau, vigentes: vig.length, contratos: g.length, abierto: vig.length > 0 || !c.est, rutMalo: !o.rutOk(c.rut, c.dv) };
    });
  });
  const cc = {};
  Object.keys(res).forEach((id) => { const r = res[id], d = r.dif.find((x) => x.id === 'centro'); if (d && r.por === 'RUT' && !r.dif.some((x) => x.id === 'fecha')) { const k = norm_(d.excel) + '|' + norm_(d.gde); cc[k] = cc[k] || { excel: d.excel, gde: d.gde, n: 0 }; cc[k].n += 1; } });
  // El cuadre cuenta personas, no contratos: lo de GDE y lo de la planilla tienen que sumar por los dos lados.
  const enc = [...ruts].filter((x) => porRut[x]).length, solo = Object.keys(porRut).filter((x) => !ruts.has(x) && !porNombre.has(x)), act = solo.filter((x) => porRut[x].some((i) => !contratos[i].est || VIGENTES.includes(contratos[i].est))).length;
  const cuadre = { gde: Object.keys(porRut).length, planilla: ruts.size, ambos: enc + porNombreP.size, solo_planilla: ruts.size - enc - porNombreP.size, solo_gde: solo.length, solo_gde_activos: act, solo_gde_cerrados: solo.length - act };
  const sobran = Object.keys(personas).map((k) => personas[k]), cuenta = (t) => Object.keys(res).filter((k) => res[k].r === t).length;
  return { filas: res, sobran, centros: Object.keys(cc).map((k) => cc[k]).sort((a, b) => b.n - a.n),
    resumen: { cuadre, filas: filas.length, coinciden: cuenta('COINCIDE'), difieren: cuenta('DIFIERE'), no_estan: cuenta('NO_ESTA'), falta_contrato: cuenta('FALTA_CONTRATO'), por_nombre: Object.keys(res).filter((k) => res[k].por === 'NOMBRE').length,
      sobran_abiertos: sobran.filter((x) => x.abierto).length, sobran_cerrados: sobran.filter((x) => !x.abierto).length, personas_gde: Object.keys(porRut).length, contratos: contratos.length,
      encontrados: [...ruts].filter((x) => porRut[x]).length, ruts: ruts.size } };
}

module.exports = { leerListado_, celda_, cruzar_, evaluar_, estado_, causal_, fecha_, esperado_, nombreEst_, norm_, EST };
