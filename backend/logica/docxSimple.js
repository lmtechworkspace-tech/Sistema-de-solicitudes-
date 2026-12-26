'use strict';

/**
 * docxSimple.js — escritor mínimo de Word (.docx) sin dependencias (2026-12-05).
 *
 * Primer Word que genera SIGSO: la «Derivación a comercial» de una minuta,
 * que se descarga para EDITARLA (Word, Google Docs, el teléfono) y enviarla.
 * Un .docx es un ZIP con XML, igual que el .xlsx: se arma con el mismo
 * construirZip_ (xlsxZip.js). Solo lo necesario: títulos con estilo de Word
 * (aparecen en el panel de navegación), párrafos, tablas con bordes y
 * cabecera de color, y pie de página.
 *
 * Bloques: { tipo: 'titulo'|'h1'|'p'|'eti'|'tabla'|'espacio', ... }
 *  - titulo/h1/p/eti: { texto } o { partes: [{ texto, negrita, color }] }
 *  - tabla: { columnas: [{ titulo, ancho (twips) }], filas: [[celda...]], clave: true
 *    (la 1.ª columna en negrita, sin fila de cabecera) }; celda = texto.
 */

const { construirZip_ } = require('./xlsxZip');

const AZUL = '17325C';
const AZUL_SUAVE = 'E8F0FA';
const BORDE = 'C9D3E0';
const TENUE = '5E6B7B';

function x_(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Un run de texto; los saltos de línea pasan a <w:br/>.
function run_(texto, o) {
  o = o || {};
  const rpr = (o.negrita ? '<w:b/>' : '') + (o.cursiva ? '<w:i/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
    (o.tam ? '<w:sz w:val="' + o.tam + '"/><w:szCs w:val="' + o.tam + '"/>' : '') + (o.mayus ? '<w:caps/>' : '') + (o.espaciado ? '<w:spacing w:val="' + o.espaciado + '"/>' : '');
  return String(texto == null ? '' : texto).split(/\r?\n/).map((l, i) =>
    '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + (i ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + x_(l) + '</w:t></w:r>').join('');
}
function runs_(b, base) {
  if (Array.isArray(b.partes)) return b.partes.map((p) => run_(p.texto, Object.assign({}, base, p))).join('');
  return run_(b.texto, base);
}
function parrafo_(contenido, ppr) { return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + contenido + '</w:p>'; }

function celda_(texto, ancho, o) {
  o = o || {};
  const tcpr = '<w:tcW w:w="' + ancho + '" w:type="dxa"/>' + (o.fondo ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fondo + '"/>' : '');
  return '<w:tc><w:tcPr>' + tcpr + '</w:tcPr>' + parrafo_(run_(texto, { negrita: o.negrita, color: o.color, tam: o.tam }), (o.junto ? '<w:keepNext/>' : '') + '<w:spacing w:before="40" w:after="40"/>') + '</w:tc>';
}

function tabla_(b) {
  const cols = b.columnas;
  const total = cols.reduce((s, c) => s + c.ancho, 0);
  const borde = (n) => '<w:' + n + ' w:val="single" w:sz="4" w:space="0" w:color="' + BORDE + '"/>';
  let xml = '<w:tbl><w:tblPr><w:tblW w:w="' + total + '" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(borde).join('') + '</w:tblBorders>' +
    '<w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    '<w:tblGrid>' + cols.map((c) => '<w:gridCol w:w="' + c.ancho + '"/>').join('') + '</w:tblGrid>';
  if (!b.clave) {
    xml += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + cols.map((c) => celda_(c.titulo, c.ancho, { negrita: true, color: 'FFFFFF', fondo: AZUL, tam: 19, junto: true })).join('') + '</w:tr>';
  }
  b.filas.forEach((f) => {
    xml += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + cols.map((c, i) => celda_(f[i], c.ancho, b.clave && i === 0 ? { negrita: true, fondo: AZUL_SUAVE } : {})).join('') + '</w:tr>';
  });
  return xml + '</w:tbl>' + parrafo_('', '<w:spacing w:after="60"/>');
}

function cuerpo_(bloques) {
  return bloques.map((b) => {
    if (b.tipo === 'titulo') return parrafo_(runs_(b), '<w:pStyle w:val="Title"/>');
    if (b.tipo === 'h1') return parrafo_(runs_(b), '<w:pStyle w:val="Heading1"/>');
    if (b.tipo === 'eti') return parrafo_(runs_(b, { negrita: true, color: AZUL, tam: 17, mayus: true, espaciado: 20 }), '<w:keepNext/><w:spacing w:after="40"/>');
    if (b.tipo === 'pregunta') return parrafo_(runs_(b, { negrita: true }), '<w:keepNext/><w:spacing w:before="200" w:after="80"/>');
    if (b.tipo === 'tenue') return parrafo_(runs_(b, { color: TENUE, tam: 19 }));
    if (b.tipo === 'tabla') return tabla_(b);
    if (b.tipo === 'espacio') return parrafo_('');
    return parrafo_(runs_(b));
  }).join('');
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function estilos_() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles ' + NS + '>' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="es-CL"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
      '<w:pPr><w:spacing w:after="60"/></w:pPr><w:rPr><w:b/><w:color w:val="' + AZUL + '"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="' + AZUL + '"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr>' +
      '<w:rPr><w:b/><w:color w:val="' + AZUL + '"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>' +
      '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '</w:styles>';
}

/**
 * Arma el .docx. `o` = { titulo (propiedades del archivo), bloques, pie }.
 * Devuelve un Buffer.
 */
function construirDocx_(o) {
  const pie = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + NS + '>' +
    parrafo_(run_(o.pie || '', { color: TENUE, tam: 16 }) + run_('  ·  Página ', { color: TENUE, tam: 16 }) +
      '<w:r><w:rPr><w:color w:val="' + TENUE + '"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r><w:rPr><w:color w:val="' + TENUE + '"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
      '<w:r><w:rPr><w:color w:val="' + TENUE + '"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>' +
      '<w:r><w:rPr><w:color w:val="' + TENUE + '"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>' +
      '<w:r><w:rPr><w:color w:val="' + TENUE + '"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>', '<w:jc w:val="right"/>') + '</w:ftr>';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + cuerpo_(o.bloques || []) +
    '<w:sectPr><w:footerReference w:type="default" r:id="rIdPie"/><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const ahora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return construirZip_([
    { nombre: '[Content_Types].xml', contenido: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { nombre: '_rels/.rels', contenido: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { nombre: 'docProps/core.xml', contenido: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + x_(o.titulo || '') + '</dc:title><dc:creator>SIGSO</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + ahora + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + ahora + '</dcterms:modified></cp:coreProperties>' },
    { nombre: 'word/_rels/document.xml.rels', contenido: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdEstilos" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rIdPie" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>' },
    { nombre: 'word/document.xml', contenido: doc },
    { nombre: 'word/styles.xml', contenido: estilos_() },
    { nombre: 'word/footer1.xml', contenido: pie }
  ]);
}

module.exports = { construirDocx_, MIME_DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
