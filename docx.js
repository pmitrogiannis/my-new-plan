'use strict';
/* =====================  Αναφορά σε Word (.docx)  =====================
   Δημιουργεί πραγματικό αρχείο .docx (Office Open XML) τοπικά, από τα ίδια blocks της αναφοράς PDF.
   Ανοίγει σε Word, Google Docs, LibreOffice και στις εφαρμογές Office του κινητού. */

const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipStore(files) { // [{name, data:Uint8Array}] → Blob (χωρίς συμπίεση· έγκυρο ZIP)
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dosT, 2], [12, dosD, 2], [14, crc, 4], [18, sz, 4], [22, sz, 4], [26, nm.length, 2], [28, 0, 2]].forEach(([o, v, n]) => n === 4 ? lh.setUint32(o, v, true) : lh.setUint16(o, v, true));
    const ch = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dosT, 2], [14, dosD, 2], [16, crc, 4], [20, sz, 4], [24, sz, 4], [28, nm.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, n]) => n === 4 ? ch.setUint32(o, v, true) : ch.setUint16(o, v, true));
    parts.push(lh.buffer, nm, f.data); central.push(ch.buffer, nm);
    off += 30 + nm.length + sz;
  }
  const csize = central.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, csize, 4], [16, off, 4], [20, 0, 2]].forEach(([o, v, n]) => n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
  return new Blob([...parts, ...central, end.buffer], { type: DOC_MIME.docx });
}

const xe = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
function wRun(text, o = {}) {
  const pr = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + (o.sz ? '<w:sz w:val="' + o.sz + '"/><w:szCs w:val="' + o.sz + '"/>' : '');
  return String(text ?? '').split('\n').map((line, i) => (i ? '<w:r><w:br/></w:r>' : '') + '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xe(line) + '</w:t></w:r>').join('');
}
function wP(runs, o = {}) {
  const pr = (o.before != null || o.after != null ? '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after != null ? o.after : 120) + '"/>' : '') + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '') + (o.keep ? '<w:keepNext/>' : '');
  return '<w:p>' + (pr ? '<w:pPr>' + pr + '</w:pPr>' : '') + runs + '</w:p>';
}
function wTable(head, rows, align, widths) {
  const n = Math.max(1, (head || rows[0] || []).length), wsum = widths && widths.length === n ? widths.reduce((a, b) => a + b, 0) : 0;
  const cols = Array.from({ length: n }, (_, j) => Math.round(9638 * (wsum ? widths[j] / wsum : 1 / n)));
  const cell = (t, j, hd) => '<w:tc><w:tcPr><w:tcW w:w="' + cols[j] + '" w:type="dxa"/>' + (hd ? '<w:shd w:val="clear" w:color="auto" w:fill="E3F1ED"/>' : '') + '</w:tcPr>' + wP(wRun(t, { b: hd, sz: 18 }), { before: 20, after: 20, jc: align && align[j] === 'r' ? 'right' : undefined }) + '</w:tc>';
  const brd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => '<w:' + s + ' w:val="single" w:sz="4" w:space="0" w:color="C9D3CE"/>').join('');
  return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' + brd + '</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + cols.map(w => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>' +
    (head ? '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + head.map((t, j) => cell(t, j, true)).join('') + '</w:tr>' : '') +
    rows.map(r => '<w:tr>' + r.map((t, j) => cell(t, j, false)).join('') + '</w:tr>').join('') + '</w:tbl>' + wP('', { before: 0, after: 80 });
}
function blocksDOCX(B) {
  let body = '';
  if (OFFICE.name) body += wP(wRun(OFFICE.name, { sz: 18, color: '68776F' }), { after: 60 });
  B.forEach(b => {
    if (b.t === 'title') body += wP(wRun(b.text, { b: true, sz: 34, color: '2F7D6D' }), { after: 160 });
    else if (b.t === 'meta') body += b.rows.map(r => wP(wRun(r[0] + ': ', { b: true, sz: 20 }) + wRun(r[1], { sz: 20 }), { after: 20 })).join('') + wP('', { after: 60 });
    else if (b.t === 'h2') body += wP(wRun(b.text, { b: true, sz: 26, color: '2F7D6D' }), { before: 240, after: 100, keep: true });
    else if (b.t === 'h3') body += wP(wRun(b.text, { b: true, sz: 22 }), { before: 160, after: 60, keep: true });
    else if (b.t === 'p') body += wP(wRun(b.text, { sz: 21 }));
    else if (b.t === 'note') body += wP(wRun(b.text, { i: true, sz: 18, color: '68776F' }));
    else if (b.t === 'kv') body += wTable(null, b.rows, ['l', 'l'], [55, 45]);
    else if (b.t === 'list') body += b.items.map(x => wP(wRun('•  ' + x, { sz: 20 }), { after: 40 })).join('');
    else if (b.t === 'table') body += wTable(b.head, b.rows, b.align, b.widths);
  });
  body += wP(wRun(PRIVACY_FOOT, { i: true, sz: 16, color: '68776F' }), { before: 240 });
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="el-GR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>';
  const enc = new TextEncoder();
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
    { name: 'word/_rels/document.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'word/document.xml', data: enc.encode(doc) },
    { name: 'word/styles.xml', data: enc.encode(styles) }
  ]);
}
