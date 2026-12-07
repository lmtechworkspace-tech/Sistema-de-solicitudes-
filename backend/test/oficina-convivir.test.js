'use strict';

// Oficina virtual para convivir (2026-12-04): practicantes con cuenta sin ficha,
// eventos (fiestas, pausas activas, cumpleaños), cumpleaños del equipo, saludos,
// y lo que va por el canal en vivo: chat, gestos, modo juego y señales de voz.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Oficina = require('../logica/oficinaVirtual');
const Convivir = require('../logica/oficinaConvivencia');
const { ejecutarAccion, ACCIONES } = require('../server/router');

const TABLAS = ['SGC_PERSONAS', 'SGC_DESCRIPTORES', 'SGC_ROLES', 'OFICINA_PUESTOS', 'OFICINA_FANTASMAS', 'JEFATURAS', 'CUENTAS_PORTAL',
  'OFICINA_ESTADOS', 'OFICINA_RESERVAS', 'OFICINA_EVENTOS', 'OFICINA_CUMPLEANOS', 'OFICINA_MENSAJES'];

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  const persona = (id, nombre, cargo) => agregarFila_(db, 'SGC_PERSONAS', { persona_id: id, usuario_email: id + '@homepymes.cl', nombre, rut: '1-9', cargo, tipo: 'INT', estado: 'ACTIVO', activa: true });
  persona('con', 'Carla Contable', 'Asistente de Contabilidad');
  persona('pre', 'Valeria Segura', 'Encargada de Prevención');
  const cuenta = (id, nombre, cargo, correo, extra = {}) => agregarFila_(db, 'CUENTAS_PORTAL', Object.assign({ cuenta_id: id, nombre, cargo, emails: JSON.stringify([correo]), activo: true }, extra));
  cuenta('c-carla', 'Carla Contable', 'Asistente', 'con@homepymes.cl');                 // tiene ficha: es la ficha
  cuenta('c-caro', 'Carolina Practicante', 'Practicante', 'carolina@gmail.com');         // practicante sin ficha
  cuenta('c-cami', 'Camila Nueva', 'Practicante de Prevención de Riesgos', 'cami@gmail.com');
  cuenta('c-jose', 'José Externo', 'Asesor', 'jose@otro.cl');                             // sin ficha, no practicante
  cuenta('c-baja', 'Ex Practicante', 'Practicante', 'baja@gmail.com', { activo: false });
  return db;
}
const CTX = {
  carla: { email: 'con@homepymes.cl', emails: ['con@homepymes.cl'], cuenta_id: 'c-carla', rol: 'DEV' },
  caro: { email: 'carolina@gmail.com', emails: ['carolina@gmail.com'], cuenta_id: 'c-caro', rol: 'DEV', nombre: 'Carolina Practicante' },
  vale: { email: 'pre@homepymes.cl', emails: ['pre@homepymes.cl'], cuenta_id: 'c-vale', rol: 'DEV' },
  adm: { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], cuenta_id: 'c-adm', rol: 'ADM', super_admin: true }
};

test('practicantes: una cuenta sin ficha con cargo «practicante» se sienta sola y se reconoce a sí misma', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const r = Oficina.getOficina(db, {}, CTX.caro);
  const por = Object.fromEntries(r.personas.map((p) => [p.persona_id, p]));
  assert.equal(por['cuenta:c-caro'].sala_id, 'rld_operaciones', 'Carolina es la practicante de Operaciones de RLD (07-12, lo indicó el dueño)');
  assert.equal(por['cuenta:c-caro'].practicante, true);
  assert.equal(por['cuenta:c-caro'].sin_ficha, true);
  assert.equal(por['cuenta:c-cami'].sala_id, 'prevencion', 'la practicante de Prevención va a Prevención');
  assert.ok(!por['cuenta:c-jose'] && !por['cuenta:c-baja'] && !por['cuenta:c-carla'], 'ni otras cuentas, ni inactivas, ni quien ya tiene ficha');
  assert.equal(r.yo.persona_id, 'cuenta:c-caro', 'Carolina controla su propio mono');
  assert.equal(por.con.practicante, false);
  assert.ok(!JSON.stringify(r).includes('carolina@gmail.com'), 'nunca sale su correo');
});

test('practicantes: quien ordena sienta, cambia o saca una cuenta; la persona operativa no puede', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  assert.ok(Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-jose', sala_id: 'operativo' }, CTX.carla)._validationError);
  const adm = Oficina.getOficina(db, {}, CTX.adm);
  assert.ok(adm.candidatos_fantasma.some((c) => c.persona_id === 'cuenta:c-jose'), 'José aparece para poder sentarlo');
  assert.ok(!adm.candidatos_fantasma.some((c) => c.persona_id === 'cuenta:c-caro'), 'Carolina ya está en la oficina');

  assert.equal(Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-jose', sala_id: 'operativo' }, CTX.adm).sala_id, 'operativo');
  assert.equal(Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-caro', sala_id: 'jefaturas' }, CTX.adm).sala_asignada, true);
  let por = Object.fromEntries(Oficina.getOficina(db, {}, CTX.adm).personas.map((p) => [p.persona_id, p]));
  assert.equal(por['cuenta:c-jose'].sala_id, 'operativo');
  assert.equal(por['cuenta:c-caro'].sala_id, 'jefaturas');

  Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-caro', sala_id: 'FUERA' }, CTX.adm);
  por = Object.fromEntries(Oficina.getOficina(db, {}, CTX.adm).personas.map((p) => [p.persona_id, p]));
  assert.ok(!por['cuenta:c-caro'], '«FUERA» la saca aunque su cargo diga practicante');
  Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-caro', sala_id: '' }, CTX.adm);
  assert.ok(Oficina.getOficina(db, {}, CTX.adm).personas.some((p) => p.persona_id === 'cuenta:c-caro'), 'vacío = vuelve a lo de su cargo');

  assert.ok(Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-carla', sala_id: 'operativo' }, CTX.adm)._validationError, 'con ficha se ordena desde la ficha');
  assert.ok(Oficina.asignarPuesto(db, { persona_id: 'cuenta:c-jose', sala_id: 'marte' }, CTX.adm)._validationError);
  assert.ok(Oficina.asignarPuesto(db, { persona_id: 'cuenta:no-existe', sala_id: 'operativo' }, CTX.adm)._validationError);
});

test('eventos: se organizan, se suman, avisan en vivo a todos y cancela quien organizó', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const avisos = [];
  Oficina.suscribir(db, CTX.vale, (e) => avisos.push(e));
  const ahora = Date.now();
  const iso = (ms) => new Date(ahora + ms).toISOString();

  // validaciones
  assert.ok(Convivir.crearEvento(db, { tipo: 'RAVE', inicio: iso(0), fin: iso(3600000) }, CTX.caro)._validationError);
  assert.ok(Convivir.crearEvento(db, { tipo: 'FIESTA', sala_id: 'bano', inicio: iso(0), fin: iso(3600000) }, CTX.caro)._validationError);
  assert.ok(Convivir.crearEvento(db, { tipo: 'FIESTA', inicio: iso(3600000), fin: iso(0) }, CTX.caro)._validationError);
  assert.ok(Convivir.crearEvento(db, { tipo: 'FIESTA', inicio: iso(0), fin: iso(9 * 3600000) }, CTX.caro)._validationError, 'máximo 8 horas');
  assert.ok(Convivir.crearEvento(db, { tipo: 'FIESTA', inicio: iso(-3 * 3600000), fin: iso(-3600000) }, CTX.caro)._validationError, 'no en el pasado');
  assert.ok(Convivir.crearEvento(db, { tipo: 'CUMPLEANOS', inicio: iso(0), fin: iso(3600000) }, CTX.caro)._validationError, 'cumpleaños de alguien');
  assert.ok(Convivir.crearEvento(db, { tipo: 'FIESTA', inicio: iso(0), fin: iso(3600000) }, null)._validationError);

  const ev = Convivir.crearEvento(db, { tipo: 'PAUSA_ACTIVA', sala_id: 'comedor', inicio: iso(0), fin: iso(10 * 60000) }, CTX.caro);
  assert.equal(ev.titulo, 'Pausa activa', 'sin título usa el del tipo');
  assert.deepEqual(ev.asistentes, ['cuenta:c-caro'], 'quien organiza ya está');
  assert.equal(ev.organizador_nombre, 'Carolina Practicante');
  const aviso = avisos.find((a) => a.tipo === 'evento' && a.accion === 'nuevo');
  assert.equal(aviso.evento.evento_id, ev.evento_id, 'a Valeria le llegó al instante');

  const u = Convivir.unirseEvento(db, { evento_id: ev.evento_id }, CTX.carla);
  assert.deepEqual(u.asistentes.sort(), ['con', 'cuenta:c-caro']);
  assert.deepEqual(Convivir.unirseEvento(db, { evento_id: ev.evento_id, unirse: false }, CTX.carla).asistentes, ['cuenta:c-caro']);

  const vivo = Oficina.estadoOficina(db, {}, CTX.vale);
  assert.equal(vivo.eventos.length, 1, 'la oficina lo ve en su estado en vivo');

  assert.ok(Convivir.cancelarEvento(db, { evento_id: ev.evento_id }, CTX.carla)._validationError, 'Carla no lo organizó');
  assert.equal(Convivir.cancelarEvento(db, { evento_id: ev.evento_id }, CTX.caro).cancelado, true);
  assert.equal(Oficina.estadoOficina(db, {}, CTX.vale).eventos.length, 0);
  assert.ok(avisos.some((a) => a.tipo === 'evento' && a.accion === 'cancelado'));
  Oficina.reiniciarPresencia_();
});

test('cumpleaños: solo día y mes, cada uno el suyo, y salen hoy y los próximos 45 días', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).split('-').map(Number);
  assert.ok(Convivir.guardarCumpleanos(db, { dia: 31, mes: 2 }, CTX.caro)._validationError, 'el 31 de febrero no existe');
  assert.ok(Convivir.guardarCumpleanos(db, { dia: 0, mes: 5 }, CTX.caro)._validationError);
  assert.ok(Convivir.guardarCumpleanos(db, { persona_id: 'con', dia: 1, mes: 1 }, CTX.caro)._validationError, 'no el de otra persona');
  assert.equal(Convivir.guardarCumpleanos(db, { dia: hoy[2], mes: hoy[1] }, CTX.caro).dia, hoy[2]);
  assert.equal(Convivir.guardarCumpleanos(db, { persona_id: 'con', dia: hoy[2], mes: hoy[1] }, CTX.adm).persona_id, 'con', 'quien ordena puede');
  const r = Oficina.estadoOficina(db, {}, CTX.caro).cumpleanos;
  assert.deepEqual(r.hoy.sort(), ['con', 'cuenta:c-caro']);
  assert.deepEqual(r.mio, { dia: hoy[2], mes: hoy[1] });
  assert.ok(!JSON.stringify(r).match(/anio|19\d\d|20\d\d/), 'nunca un año');
  // cambiar = reemplaza; quitar = desaparece
  Convivir.guardarCumpleanos(db, { quitar: true }, CTX.caro);
  assert.deepEqual(Oficina.estadoOficina(db, {}, CTX.caro).cumpleanos.hoy, ['con']);
  // días que faltan (con 29 de febrero en año no bisiesto)
  assert.equal(Convivir.diasHasta_(5, 12, { y: 2026, m: 12, d: 4 }), 1);
  assert.equal(Convivir.diasHasta_(3, 12, { y: 2026, m: 12, d: 4 }), 364);
  assert.equal(Convivir.diasHasta_(29, 2, { y: 2027, m: 2, d: 28 }), 0);
});

test('saludos: tarjeta de cumpleaños y muro del evento; borra quien escribió', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  assert.ok(Convivir.dejarSaludo(db, { para_tipo: 'CUMPLEANOS', para_id: 'con', texto: '   ' }, CTX.caro)._validationError);
  assert.ok(Convivir.dejarSaludo(db, { para_tipo: 'EVENTO', para_id: 'no-existe', texto: 'hola' }, CTX.caro)._validationError);
  const s = Convivir.dejarSaludo(db, { para_tipo: 'CUMPLEANOS', para_id: 'con', texto: '¡Feliz cumpleaños, Carla! 🎂' }, CTX.caro);
  assert.equal(s.autor_nombre, 'Carolina Practicante');
  const vistos = Convivir.getSaludos(db, { para_tipo: 'CUMPLEANOS', para_id: 'con' }, CTX.carla).saludos;
  assert.equal(vistos.length, 1);
  assert.equal(vistos[0].puede_borrar, false, 'Carla no lo escribió');
  assert.ok(Convivir.borrarSaludo(db, { mensaje_id: s.mensaje_id }, CTX.carla)._validationError);
  assert.equal(Convivir.borrarSaludo(db, { mensaje_id: s.mensaje_id }, CTX.caro).borrado, true);
  assert.equal(Convivir.getSaludos(db, { para_tipo: 'CUMPLEANOS', para_id: 'con' }, CTX.carla).saludos.length, 0);
  assert.equal(Convivir.dejarSaludo(db, { para_tipo: 'CUMPLEANOS', para_id: 'con', texto: 'x'.repeat(500) }, CTX.caro).texto.length, 240);
});

test('en vivo: chat y gestos llegan a todos, con límite de velocidad', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const aVale = [], aCaro = [];
  Oficina.suscribir(db, CTX.vale, (e) => aVale.push(e), 1000);
  Oficina.suscribir(db, CTX.caro, (e) => aCaro.push(e), 1000);
  const r = Oficina.presencia(db, { chat: '  hola   equipo  ', ligero: true }, CTX.caro, 2000);
  assert.equal(r.chat.texto, 'hola equipo');
  const m = aVale.find((e) => e.tipo === 'chat');
  assert.equal(m.nombre, 'Carolina'); assert.equal(m.texto, 'hola equipo');
  assert.ok(!aCaro.some((e) => e.tipo === 'chat'), 'a una misma no le vuelve');
  assert.ok(Oficina.presencia(db, { chat: 'otra', ligero: true }, CTX.caro, 2100)._validationError, 'muy rápido');
  Oficina.presencia(db, { chat: 'x'.repeat(400), ligero: true }, CTX.caro, 3000);
  assert.equal(aVale.filter((e) => e.tipo === 'chat').pop().texto.length, 200);
  // quien abre la oficina después ve el chat reciente
  const tarde = [];
  Oficina.suscribir(db, CTX.carla, (e) => tarde.push(e), 4000);
  assert.equal(tarde[0].chat.length, 2);

  Oficina.presencia(db, { gesto: 'fiesta', ligero: true }, CTX.caro, 5000);
  Oficina.presencia(db, { gesto: 'fiesta', ligero: true }, CTX.caro, 5050); // muy rápido: no sale
  Oficina.presencia(db, { gesto: '<script>', ligero: true }, CTX.caro, 6000); // no es un gesto
  assert.deepEqual(aVale.filter((e) => e.tipo === 'gesto').map((e) => e.gesto), ['fiesta']);
  assert.ok(!JSON.stringify(aVale).includes('@'), 'nunca correos');
  Oficina.reiniciarPresencia_();
});

test('modo juego: solo pinta quien juega, a quien juega; marcador del día e invulnerable al revivir', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const aVale = [], aCaro = [];
  const t0 = Date.now();
  Oficina.suscribir(db, CTX.vale, (e) => aVale.push(e), t0);
  Oficina.suscribir(db, CTX.caro, (e) => aCaro.push(e), t0);
  const claveVale = aVale[0].yo, claveCaro = aCaro[0].yo;
  // Carolina no juega todavía: no puede pintar
  Oficina.presencia(db, { estado: { x: 0, z: 0 }, ligero: true }, CTX.caro, t0);
  assert.equal(Oficina.presencia(db, { golpe: 'npc:con', ligero: true }, CTX.caro, t0 + 10).golpe.ok, false);
  // las dos juegan; recién entradas, no se pueden pintar (2,5 s)
  Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true, color: '#ff0066' }, ligero: true }, CTX.caro, t0 + 20);
  Oficina.presencia(db, { estado: { x: 1, z: 0, juego: true, color: 'rojo' }, ligero: true }, CTX.vale, t0 + 30);
  assert.equal(aCaro.filter((e) => e.tipo === 'pos').pop().color, '', 'colores raros no pasan');
  assert.equal(Oficina.presencia(db, { golpe: claveVale, ligero: true }, CTX.caro, t0 + 100).golpe.ok, false, 'recién entró');
  const g = Oficina.presencia(db, { golpe: claveVale, ligero: true }, CTX.caro, t0 + 3000).golpe;
  assert.equal(g.ok, true); assert.equal(g.puntos, 3);
  assert.equal(aVale.find((e) => e.tipo === 'golpe').nombre, 'Carolina', 'a Valeria le llega que la pintaron');
  assert.ok(aCaro.some((e) => e.tipo === 'pintado' && e.a_nombre === 'Valeria'));
  assert.equal(Oficina.presencia(db, { golpe: claveVale, ligero: true }, CTX.caro, t0 + 3400).golpe.ok, false, 'ya está en el suelo');
  // un dato viejo de Valeria («de pie») no la levanta; revive cuando su pantalla lo dice
  Oficina.presencia(db, { estado: { x: 1, z: 0, juego: true, caido: false }, ligero: true }, CTX.vale, t0 + 3100);
  assert.equal(Oficina.presencia(db, { golpe: claveVale, ligero: true }, CTX.caro, t0 + 3500).golpe.ok, false);
  Oficina.presencia(db, { estado: { x: 1, z: 0, juego: true, caido: false }, ligero: true }, CTX.vale, t0 + 6200);
  assert.equal(Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true }, golpe: claveVale, ligero: true }, CTX.caro, t0 + 7000).golpe.ok, false, 'invulnerable al revivir');
  assert.equal(Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true }, golpe: claveVale, ligero: true }, CTX.caro, t0 + 9000).golpe.ok, true);
  // compañeros de la oficina (no juegan): 1 punto, con freno
  assert.equal(Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true }, golpe: 'npc:con', ligero: true }, CTX.caro, t0 + 9100).golpe.ok, true);
  assert.equal(Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true }, golpe: 'npc:pre', ligero: true }, CTX.caro, t0 + 9200).golpe.ok, false, 'muy rápido');
  const lista = Oficina.presencia(db, {}, CTX.carla, t0 + 9300).marcador;
  assert.deepEqual(lista.map((m) => [m.nombre, m.puntos, m.caidas]), [['Carolina', 7, 0], ['Valeria', 0, 2]]);
  assert.ok(!lista.some((m) => m.clave === claveCaro && m.nombre !== 'Carolina'));
  // el vuelo de la bolita llega a los demás, recortado
  Oficina.presencia(db, { estado: { x: 0, z: 0, juego: true }, tiro: { o: [0, 1.6, 0], d: [999, 1.2, -5] }, ligero: true }, CTX.caro, t0 + 9500);
  assert.deepEqual(aVale.filter((e) => e.tipo === 'tiro').pop().d, [30, 1.2, -5]);
  Oficina.reiniciarPresencia_();
});

test('voz en vivo: la señal llega solo a quien va dirigida y solo si está en la oficina', () => {
  Oficina.reiniciarPresencia_();
  const db = db_();
  const aVale = [], aCarla = [];
  Oficina.suscribir(db, CTX.vale, (e) => aVale.push(e));
  Oficina.suscribir(db, CTX.carla, (e) => aCarla.push(e));
  const claveVale = aVale[0].yo;
  assert.equal(Oficina.presencia(db, { senal: { a: claveVale, d: { t: 'oferta', sdp: 'v=0' } }, ligero: true }, CTX.caro).senal, undefined, 'Valeria aún no está moviéndose');
  Oficina.presencia(db, { estado: { x: 1, z: 0, voz: true }, ligero: true }, CTX.vale);
  assert.equal(Oficina.presencia(db, { senal: { a: claveVale, d: { t: 'oferta', sdp: 'v=0' } }, ligero: true }, CTX.caro).senal, true);
  const s = aVale.find((e) => e.tipo === 'senal');
  assert.deepEqual(s.d, { t: 'oferta', sdp: 'v=0' }); assert.equal(s.nombre, 'Carolina');
  assert.ok(!aCarla.some((e) => e.tipo === 'senal'), 'a nadie más');
  assert.equal(Oficina.presencia(db, { senal: { a: claveVale, d: { sdp: 'x'.repeat(20000) } }, ligero: true }, CTX.caro).senal, undefined, 'muy grande');
  Oficina.reiniciarPresencia_();
});

test('las acciones nuevas están en el router y piden sesión', async () => {
  for (const a of ['crearEventoOficina', 'unirseEventoOficina', 'cancelarEventoOficina', 'guardarCumpleanosOficina', 'dejarSaludoOficina', 'getSaludosOficina', 'borrarSaludoOficina']) {
    assert.equal(typeof ACCIONES[a], 'function', a);
  }
  const db = db_();
  sembrarTabla_(db, 'SESIONES_PORTAL', COLUMNAS.SESIONES_PORTAL, []);
  assert.equal((await ejecutarAccion(db, 'crearEventoOficina', { portal_token: 'no-existe', tipo: 'FIESTA' }, {})).status, 403);
  assert.ok(leerFilas_(db, 'OFICINA_EVENTOS', COLUMNAS.OFICINA_EVENTOS).length === 0);
});
