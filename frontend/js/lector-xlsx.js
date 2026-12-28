/**
 * lector-xlsx.js — lee un .xlsx (y el .xls antiguo) en el NAVEGADOR, sin librerías: el .xlsx es
 * un ZIP con XML adentro. Se descomprime con DecompressionStream
 * ('deflate-raw', nativo en Chrome/Edge/Firefox/Safari actuales) y se sacan
 * las celdas con expresiones regulares (DOMParser choca con TrustedHTML en
 * algunos navegadores y es más lento en hojas grandes).
 *
 * Uso: SigsoLectorXlsx.leer(archivo|ArrayBuffer) -> Promise<[{ hoja, filas }]>
 * `filas` es un arreglo por fila (respetando el número de fila de Excel) de
 * celdas como texto: números y fechas quedan como el valor crudo de Excel
 * (las fechas son el número de serie; el servidor las convierte).
 *
 * También corre en Node 18+ (mismo código) para probarlo con archivos reales.
 */
(function (raiz) {
  'use strict';

  function dec_(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); })
      .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&amp;/g, '&');
  }
  function colNum_(ref) {
    var l = ref.replace(/\d+/g, ''), n = 0;
    for (var i = 0; i < l.length; i++) n = n * 26 + (l.charCodeAt(i) - 64);
    return n - 1;
  }

  // --- ZIP: directorio central -> entradas ---------------------------------------------
  function entradas_(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf);
    var fin = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error('El archivo no es un .xlsx válido.');
    var total = dv.getUint16(fin + 10, true), p = dv.getUint32(fin + 16, true);
    var mapa = {}, td = new TextDecoder('utf-8');
    for (var k = 0; k < total; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var metodo = dv.getUint16(p + 10, true), comprimido = dv.getUint32(p + 20, true);
      var largoNombre = dv.getUint16(p + 28, true), largoExtra = dv.getUint16(p + 30, true), largoCom = dv.getUint16(p + 32, true);
      var local = dv.getUint32(p + 42, true);
      var nombre = td.decode(u8.subarray(p + 46, p + 46 + largoNombre));
      mapa[nombre] = { metodo: metodo, comprimido: comprimido, local: local };
      p += 46 + largoNombre + largoExtra + largoCom;
    }
    return mapa;
  }
  function inflar_(datos) {
    var ds = new DecompressionStream('deflate-raw');
    var flujo = new Blob([datos]).stream().pipeThrough(ds);
    return new Response(flujo).arrayBuffer();
  }
  function leerEntrada_(buf, mapa, nombre) {
    var e = mapa[nombre];
    if (!e) return Promise.resolve('');
    var dv = new DataView(buf);
    var ini = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
    var datos = new Uint8Array(buf, ini, e.comprimido);
    var p = e.metodo === 0 ? Promise.resolve(datos) : inflar_(datos);
    return p.then(function (b) { return new TextDecoder('utf-8').decode(b); });
  }

  // --- XML de Excel -> filas ---------------------------------------------------------------
  function cadenas_(xml) {
    return (xml.match(/<si>[\s\S]*?<\/si>/g) || []).map(function (si) {
      // Texto con formato: varias <t> dentro de <r>; los <rPh> (fonética) no van.
      var limpio = si.replace(/<rPh[\s\S]*?<\/rPh>/g, '');
      return dec_((limpio.match(/<t[^>]*>[^<]*<\/t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join(''));
    });
  }
  /**
   * Color de relleno de cada estilo (índice = atributo s de la celda): 'RRGGBB'
   * si es sólido con color explícito, '' si no. Lo usan las fichas de
   * anotaciones (azul = resuelta).
   */
  function estilos_(xml) {
    if (!xml) return [];
    var fills = [];
    var fillsXml = (xml.match(/<fills[^>]*>([\s\S]*?)<\/fills>/) || [])[1] || '';
    (fillsXml.match(/<fill\/>|<fill>[\s\S]*?<\/fill>/g) || []).forEach(function (f) {
      var rgb = (f.match(/<fgColor [^>]*rgb="([0-9A-Fa-f]{6,8})"/) || [])[1] || '';
      fills.push(/patternType="solid"/.test(f) && rgb ? rgb.slice(-6).toUpperCase() : '');
    });
    var xfs = (xml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/) || [])[1] || '';
    return (xfs.match(/<xf [^>]*?(\/>|>[\s\S]*?<\/xf>)/g) || []).map(function (x) {
      return fills[Number((x.match(/ fillId="(\d+)"/) || [])[1] || 0)] || '';
    });
  }
  function filas_(xml, ss, est, conFormulas) {
    var filas = [], colores = est ? [] : null, formulas = conFormulas ? [] : null;
    var reFila = /<row [^>]*?(\/>|>[\s\S]*?<\/row>)/g, m;
    while ((m = reFila.exec(xml))) {
      var r = m[0];
      var num = Number((r.match(/^<row [^>]*?r="(\d+)"/) || [])[1] || (filas.length + 1));
      var fila = [];
      var celdas = r.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) || [];
      for (var i = 0; i < celdas.length; i++) {
        var c = celdas[i];
        var ref = (c.match(/ r="([A-Z]+)\d+"/) || [])[1];
        if (!ref) continue;
        var t = (c.match(/ t="([^"]*)"/) || [])[1];
        var v = (c.match(/<v>([^<]*)<\/v>/) || [])[1];
        var val;
        if (t === 's') val = ss[Number(v)];
        else if (t === 'inlineStr') val = dec_((c.match(/<t[^>]*>([^<]*)<\/t>/) || [])[1] || '');
        else val = v === undefined ? '' : dec_(v);
        // Finanzas v2 (FIN-18): la fórmula se conserva como evidencia (texto), nunca se ejecuta.
        if (formulas) {
          var fx = c.match(/<f[^>]*>([^<]*)<\/f>/);
          if (fx && fx[1]) (formulas[num - 1] = formulas[num - 1] || [])[colNum_(ref)] = '=' + dec_(fx[1]);
        }
        if (val !== undefined && val !== '') {
          fila[colNum_(ref)] = String(val);
          if (est) {
            var color = est[Number((c.match(/ s="(\d+)"/) || [])[1] || 0)];
            if (color && color !== 'FFFFFF') (colores[num - 1] = colores[num - 1] || {})[colNum_(ref)] = color;
          }
        }
      }
      filas[num - 1] = fila;
    }
    for (var j = 0; j < filas.length; j++) if (!filas[j]) filas[j] = [];
    return { filas: filas, colores: colores, formulas: formulas };
  }

  /**
   * @param {File|Blob|ArrayBuffer} fuente
   * @param {{ hojas?: function(nombre):boolean, colores?: function(nombre):boolean }} opciones
   *   filtro de hojas a leer; en las hojas donde `colores` dice true, cada hoja
   *   trae también `colores`: [fila][columna] = 'RRGGBB' (solo celdas con valor y relleno)
   */
  function leer(fuente, opciones) {
    opciones = opciones || {};
    var bufP = fuente instanceof ArrayBuffer ? Promise.resolve(fuente) : fuente.arrayBuffer();
    return bufP.then(function (buf) {
      var ini = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      if (ini[0] === 0xD0 && ini[1] === 0xCF) return xls_(buf, opciones);
      if (ini[0] !== 0x50) { var web = html_(buf); if (web) return web; }
      var mapa = entradas_(buf);
      return Promise.all([
        leerEntrada_(buf, mapa, 'xl/sharedStrings.xml'),
        leerEntrada_(buf, mapa, 'xl/workbook.xml'),
        leerEntrada_(buf, mapa, 'xl/_rels/workbook.xml.rels'),
        opciones.colores ? leerEntrada_(buf, mapa, 'xl/styles.xml') : Promise.resolve('')
      ]).then(function (base) {
        var ss = cadenas_(base[0]), wb = base[1], rels = base[2], est = opciones.colores ? estilos_(base[3]) : null;
        var hojas = [], re = /<sheet [^>]*>/g, m;
        while ((m = re.exec(wb))) {
          var nombre = dec_((m[0].match(/ name="([^"]*)"/) || [])[1] || '');
          var rid = (m[0].match(/ r:id="([^"]*)"/) || [])[1] || '';
          var rel = rels.match(new RegExp('<Relationship [^>]*Id="' + rid + '"[^>]*>')) || [];
          var destino = ((rel[0] || '').match(/Target="([^"]*)"/) || [])[1] || '';
          var oculta = /\sstate="(hidden|veryHidden)"/.test(m[0]);
          if (!opciones.hojas || opciones.hojas(nombre)) hojas.push({ nombre: nombre, oculta: oculta, ruta: destino.replace(/^\/?(xl\/)?/, 'xl/') });
        }
        // De a una: una hoja grande descomprimida pesa decenas de MB en memoria.
        var salida = [];
        return hojas.reduce(function (p, h) {
          return p.then(function () {
            return leerEntrada_(buf, mapa, h.ruta).then(function (xml) {
              var r = filas_(xml, ss, est && opciones.colores(h.nombre) ? est : null, !!opciones.formulas);
              var hoja = { hoja: h.nombre, filas: r.filas, oculta: !!h.oculta };
              if (r.colores) hoja.colores = r.colores;
              if (r.formulas) hoja.formulas = r.formulas;
              salida.push(hoja);
            });
          });
        }, Promise.resolve()).then(function () { return salida; });
      });
    });
  }

  // --- Excel antiguo (.xls, 1997-2003): un contenedor OLE con registros BIFF8 --------------------------------------
  function flujoXls_(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), tam = 1 << dv.getUint16(30, true), chico = 1 << dv.getUint16(32, true), FIN = 0xFFFFFFFA;
    var pos = function (s) { return (s + 1) * tam; }, fat = [], dif = [], i, s;
    for (i = 0; i < 109; i++) dif.push(dv.getUint32(76 + i * 4, true));
    for (s = dv.getUint32(68, true); s < FIN && pos(s) + tam <= buf.byteLength && dif.length < 1e5;) { for (i = 0; i < tam / 4 - 1; i++) dif.push(dv.getUint32(pos(s) + i * 4, true)); s = dv.getUint32(pos(s) + tam - 4, true); }
    dif.forEach(function (d) { if (d < FIN && pos(d) + tam <= buf.byteLength) for (var k = 0; k < tam / 4; k++) fat.push(dv.getUint32(pos(d) + k * 4, true)); });
    var unir = function (ini, tabla, t, leerDe) { var l = [], n = 0, v = 0; for (var x = ini; x < FIN && v <= tabla.length; x = tabla[x], v++) { var p = leerDe(x, t); l.push(p); n += p.length; } var r = new Uint8Array(n), o = 0; l.forEach(function (p) { r.set(p, o); o += p.length; }); return r; };
    var grande = function (x) { return u8.subarray(pos(x), pos(x) + tam); }, dir = unir(dv.getUint32(48, true), fat, tam, grande), dd = new DataView(dir.buffer), hay = null, raizD = null;
    for (i = 0; i + 128 <= dir.length; i += 128) {
      var n = '', ln = Math.max(0, dd.getUint16(i + 64, true) / 2 - 1); for (var k = 0; k < ln && k < 32; k++) n += String.fromCharCode(dd.getUint16(i + k * 2, true));
      var x = { ini: dd.getUint32(i + 116, true), largo: dd.getUint32(i + 120, true) }; if (dir[i + 66] === 5) raizD = x; if (n === 'Workbook') hay = x;
    }
    if (!hay) throw new Error('Este .xls es muy antiguo o está protegido. Ábrelo en Excel y guárdalo como .xlsx.');
    if (hay.largo >= dv.getUint32(56, true)) return unir(hay.ini, fat, tam, grande).subarray(0, hay.largo);
    var mini = unir(raizD.ini, fat, tam, grande), mf = unir(dv.getUint32(60, true), fat, tam, grande), md = new DataView(mf.buffer), mt = []; for (i = 0; i + 4 <= mf.length; i += 4) mt.push(md.getUint32(i, true));
    return unir(hay.ini, mt, chico, function (y) { return mini.subarray(y * chico, (y + 1) * chico); }).subarray(0, hay.largo);
  }
  function xls_(buf, opciones) {
    var b = flujoXls_(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), R = [], p = 0;
    while (p + 4 <= b.length) { var t = dv.getUint16(p, true), n = dv.getUint16(p + 2, true); if (p + 4 + n > b.length) break; R.push({ t: t, p: p, d: b.subarray(p + 4, p + 4 + n) }); p += 4 + n; }
    var u16 = function (d, o) { return d[o] | d[o + 1] << 8; }, u32 = function (d, o) { return (u16(d, o) + u16(d, o + 2) * 65536); };
    var rk = function (v) { var x; if (v & 2) x = v >> 2; else { var z = new DataView(new ArrayBuffer(8)); z.setInt32(4, v & ~3, true); x = z.getFloat64(0, true); } return v & 1 ? x / 100 : x; }, dbl = function (d, o) { return new DataView(d.buffer, d.byteOffset + o, 8).getFloat64(0, true); };
    // Un texto puede quedar partido entre un registro y su continuación; ahí se repite el byte que dice cómo está escrito.
    var texto = function (c, largo, op) { var s = ''; while (largo > 0) { if (c.o >= c.l[c.i].length) { c.i += 1; c.o = 0; if (!c.l[c.i]) break; op = c.l[c.i][c.o++]; } var d = c.l[c.i], a = op & 1; s += String.fromCharCode(a ? u16(d, c.o) : d[c.o]); c.o += a ? 2 : 1; largo -= 1; } return s; };
    var pasa = function (c, k) { while (k > 0 && c.l[c.i]) { var q = Math.min(k, c.l[c.i].length - c.o); c.o += q; k -= q; if (k > 0) { c.i += 1; c.o = 0; } } }, junto = function (c) { if (c.l[c.i] && c.o >= c.l[c.i].length) { c.i += 1; c.o = 0; } };
    var SS = [], hojas = [], porPos = {};
    R.forEach(function (r, i) {
      if (r.t === 0x85) { var h = { pos: u32(r.d, 0), oculta: (r.d[4] & 3) !== 0, tipo: r.d[5] }; h.nombre = texto({ l: [r.d], i: 0, o: 8 }, r.d[6], r.d[7]); if (h.tipo === 0) hojas.push(h); }
      if (r.t === 0xFC) {
        var l = [r.d], c = { l: l, i: 0, o: 8 }; for (var j = i + 1; R[j] && R[j].t === 0x3C; j++) l.push(R[j].d);
        for (var k = u32(r.d, 4); k > 0; k--) { junto(c); var d = c.l[c.i]; if (!d) break; var ln = u16(d, c.o), op = d[c.o + 2], ri = 0, ex = 0; c.o += 3; if (op & 8) { ri = u16(d, c.o); c.o += 2; } if (op & 4) { ex = u32(d, c.o); c.o += 4; } SS.push(texto(c, ln, op)); pasa(c, ri * 4 + ex); }
      }
      porPos[r.p] = i;
    });
    return hojas.filter(function (h) { return !opciones.hojas || opciones.hojas(h.nombre); }).map(function (h) {
      var F = [], pon = function (f, c, v) { if (v === '' || v === undefined) return; while (F.length <= f) F.push([]); F[f][c] = String(v); }, espera = null, hondo = 0;
      for (var i = porPos[h.pos]; R[i]; i++) {
        var r = R[i], d = r.d, f = u16(d, 0), c = u16(d, 2);
        if (r.t === 0x809) hondo += 1; else if (r.t === 0x0A) { hondo -= 1; if (!hondo) break; } else if (hondo > 1) continue;
        else if (r.t === 0xFD) pon(f, c, SS[u32(d, 6)]); else if (r.t === 0x27E) pon(f, c, rk(u32(d, 6) | 0)); else if (r.t === 0x203) pon(f, c, dbl(d, 6));
        else if (r.t === 0xBD) { for (var k = 0; 4 + k * 6 + 6 <= d.length - 2; k++) pon(f, c + k, rk(u32(d, 6 + k * 6) | 0)); }
        else if (r.t === 0x204) pon(f, c, texto({ l: [d], i: 0, o: 9 }, u16(d, 6), d[8]));
        else if (r.t === 0x06) { if (u16(d, 12) !== 0xFFFF) pon(f, c, dbl(d, 6)); else espera = d[6] === 0 ? [f, c] : null; }
        else if (r.t === 0x207 && espera) { pon(espera[0], espera[1], texto({ l: [d], i: 0, o: 3 }, u16(d, 0), d[2])); espera = null; }
      }
      return { hoja: h.nombre, filas: F, oculta: h.oculta };
    });
  }
  /** Muchos sistemas bajan «.xls» que por dentro son una tabla de página web. */
  function html_(buf) {
    var t = new TextDecoder('utf-8').decode(buf); if (t.indexOf('\ufffd') !== -1) t = new TextDecoder('windows-1252').decode(buf);
    if (!/<table/i.test(t)) return null;
    return [{ hoja: 'Hoja1', oculta: false, filas: (t.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).map(function (r) {
      var f = []; (r.match(/<t[dh][\s>][\s\S]*?<\/t[dh]>/gi) || []).forEach(function (c) { var n = Number((c.match(/colspan="?(\d+)/i) || [])[1] || 1); f.push(dec_(c.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ')).replace(/\s+/g, ' ').trim()); while (--n > 0) f.push(''); }); return f;
    }) }];
  }

  /** El texto de una de las partes de un .docx o .xlsx (por ejemplo «word/document.xml»). */
  function parte(fuente, nombre) {
    return (fuente instanceof ArrayBuffer ? Promise.resolve(fuente) : fuente.arrayBuffer()).then(function (buf) { return leerEntrada_(buf, entradas_(buf), nombre); });
  }
  /**
   * Un Word con tablas -> [{ p }] o [{ fila: [celdas] }], en orden. Lo borrado con control de cambios no se lee.
   */
  function word(fuente) {
    return parte(fuente, 'word/document.xml').then(function (xml) {
      var txt = function (x) { return dec_((x.match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:br\/>|<w:tab\/>|<\/w:p>/g) || []).map(function (t) { return /^<w:t[ >]/.test(t) ? t.replace(/<[^>]+>/g, '') : ' '; }).join('')).replace(/\s+/g, ' ').trim(); };
      var out = [], limpio = xml.replace(/<w:p(?: [^>]*)?\/>/g, '').replace(/<w:tr(?: [^>]*)?\/>/g, '');
      (limpio.match(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g) || []).forEach(function (b) {
        if (b.indexOf('<w:tbl>') !== 0) { var t = txt(b); if (t) out.push({ p: t }); return; }
        (b.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).forEach(function (r) { out.push({ fila: (r.match(/<w:tc[ >][\s\S]*?<\/w:tc>/g) || []).map(txt) }); });
      });
      return out;
    });
  }

  /**
   * Un .csv o .txt -> filas de celdas. El separador (punto y coma, tabulación o coma) es el que más se repite en la fila de
   * títulos: un tabulador suelto dentro de un nombre no cambia cómo se separa el resto. Respeta las comillas de Excel.
   */
  function csv(fuente) {
    var t = fuente;
    if (typeof t !== 'string') { t = new TextDecoder('utf-8').decode(fuente); if (t.indexOf('\ufffd') !== -1) t = new TextDecoder('windows-1252').decode(fuente); }
    t = t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    var lineas = t.split('\n'), titulos = lineas.slice(0, 15).filter(function (l) { return /(^|[;,\t])\s*"?\s*(rut|run|r\.u\.t\.?)\b/i.test(l); });
    var mira = titulos.length ? titulos : lineas, sep = ';', mejor = 0;
    [';', '\t', ','].forEach(function (s) { var n = Math.max.apply(null, [0].concat(mira.slice(0, 200).map(function (l) { return l.split(s).length - 1; }))); if (n > mejor) { mejor = n; sep = s; } });
    var filas = [], fila = [], i = 0, com = /"((?:[^"]|"")*)"[ ]*(?=[;,\t\n]|$)/y;
    var pon = function (c) { fila.push(c.replace(/[\t\n]+/g, ' ').trim()); };
    while (i <= t.length) {
      com.lastIndex = i; var m = t[i] === '"' ? com.exec(t) : null, fin;
      if (m && (com.lastIndex === t.length || t[com.lastIndex] === '\n' || t[com.lastIndex] === sep)) { pon(m[1].replace(/""/g, '"')); fin = com.lastIndex; }
      else { fin = i; while (fin < t.length && t[fin] !== sep && t[fin] !== '\n') fin++; pon(t.slice(i, fin)); }
      if (t[fin] !== sep) { filas.push(fila); fila = []; }
      i = fin + 1;
    }
    return filas;
  }

  var api = { leer: leer, word: word, csv: csv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.SigsoLectorXlsx = api;
})(typeof window !== 'undefined' ? window : this);
