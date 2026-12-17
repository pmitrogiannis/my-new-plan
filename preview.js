'use strict';
/* =====================  Αρχεία PDF / Word: έλεγχος τύπου και προεπισκόπηση  =====================
   Όλα γίνονται τοπικά στη συσκευή. Το PDF αποδίδεται με το PDF.js (vendor/pdfjs, φορτώνεται μόνο όταν χρειαστεί).
   Για Word (.docx) εμφανίζεται το κείμενο του εγγράφου· για παλιά .doc δεν υπάρχει προεπισκόπηση (μόνο Άνοιγμα/Λήψη). */

const DOC_MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword' };
const DOC_ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/* Τύπος αρχείου από το περιεχόμενο (όχι μόνο από το όνομα): pdf | docx | doc | null */
async function docKind(file) {
  const b = new Uint8Array(await file.slice(0, 8).arrayBuffer()), is = (...x) => x.every((v, i) => b[i] === v);
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name || '') || [])[1];
  const e = ext ? ext.toLowerCase() : '';
  if (is(0x25, 0x50, 0x44, 0x46)) return 'pdf';                                         // %PDF
  if (is(0x50, 0x4b, 0x03, 0x04) && (e === 'docx' || file.type === DOC_MIME.docx)) return 'docx'; // ZIP (Office Open XML)
  if (is(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1) && (e === 'doc' || file.type === DOC_MIME.doc)) return 'doc'; // OLE2
  return null;
}
const kindOfMeta = f => f.type === DOC_MIME.pdf ? 'pdf' : f.type === DOC_MIME.docx ? 'docx' : f.type === DOC_MIME.doc ? 'doc' : (f.type || '').startsWith('image/') ? 'img' : '';
const fileIcon = f => ({ pdf: '📄 ', docx: '📝 ', doc: '📝 ', img: '🖼️ ' })[kindOfMeta(f)] || '📎 ';

/* ---------- PDF.js ---------- */
let pdfjsP = null;
function loadPdfjs() {
  if (!pdfjsP) pdfjsP = import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href).then(m => {
    m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href; return m;
  }).catch(e => { pdfjsP = null; throw e; });
  return pdfjsP;
}
async function renderPdfInto(blob, box, maxPages) {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', location.href).href }).promise;
  const n = Math.min(doc.numPages, maxPages || doc.numPages), width = Math.max(240, box.clientWidth || 320), dpr = Math.min(2, window.devicePixelRatio || 1);
  box.innerHTML = '';
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (width / vp0.width) * dpr });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.className = 'pvpage';
    c.setAttribute('aria-label', 'Σελίδα ' + i);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    box.appendChild(c);
  }
  if (doc.numPages > n) { const p = document.createElement('p'); p.className = 'muted small'; p.textContent = 'Σελίδα 1 από ' + doc.numPages + '. Πάτα «Άνοιγμα» για όλες τις σελίδες.'; box.appendChild(p); }
  doc.destroy();
}

/* ---------- Word (.docx): ανάγνωση του word/document.xml χωρίς εξωτερική βιβλιοθήκη ---------- */
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('no-inflate');
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function zipEntry(buf, name) {
  const u = new Uint8Array(buf), v = new DataView(buf);
  let e = -1; for (let i = u.length - 22; i >= Math.max(0, u.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('zip');
  let p = v.getUint32(e + 16, true); const cnt = v.getUint16(e + 10, true), td = new TextDecoder();
  for (let k = 0; k < cnt; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    if (td.decode(u.subarray(p + 46, p + 46 + nl)) === name) {
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u.subarray(start, start + csize);
      return method === 0 ? data : method === 8 ? await inflateRaw(data) : Promise.reject(new Error('method'));
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('not-found');
}
async function docxHTML(blob) {
  const xml = new TextDecoder().decode(await zipEntry(await blob.arrayBuffer(), 'word/document.xml'));
  const d = new DOMParser().parseFromString(xml, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const body = d.getElementsByTagNameNS(W, 'body')[0]; if (!body) throw new Error('docx');
  const ptext = p => { let t = ''; p.querySelectorAll('*').forEach(n => { if (n.namespaceURI !== W) return; if (n.localName === 't') t += n.textContent; else if (n.localName === 'tab') t += '\t'; else if (n.localName === 'br' || n.localName === 'cr') t += '\n'; }); return t; };
  let h = '', chars = 0;
  for (const n of body.children) {
    if (chars > 20000) { h += '<p class="muted small">… (το υπόλοιπο κείμενο φαίνεται με «Άνοιγμα»)</p>'; break; }
    if (n.localName === 'p') { const t = ptext(n); chars += t.length; h += t.trim() ? '<p>' + esc(t) + '</p>' : ''; }
    else if (n.localName === 'tbl') {
      h += '<table>' + [...n.children].filter(r => r.localName === 'tr').map(r => '<tr>' + [...r.children].filter(c => c.localName === 'tc').map(c => { const t = [...c.children].filter(x => x.localName === 'p').map(ptext).join('\n'); chars += t.length; return '<td>' + esc(t) + '</td>'; }).join('') + '</tr>').join('') + '</table>';
    }
  }
  return h || '<p class="muted">Το έγγραφο δεν περιέχει κείμενο για προεπισκόπηση.</p>';
}

/* ---------- προεπισκόπηση σε κάρτα ---------- */
const PV = new Map(); // id → στοιχείο με την έτοιμη προεπισκόπηση (για να μην ξαναζωγραφίζεται σε κάθε render)
const pvBox = (id, opts) => '<div class="pv" data-pv="' + esc(id) + '"' + (opts && opts.all ? ' data-all="1"' : '') + '><p class="muted small" style="margin:0">Φόρτωση προεπισκόπησης…</p></div>';
async function fillPreview(box, blob, kind, all) {
  try {
    if (kind === 'pdf') await renderPdfInto(blob, box, all ? 0 : 1);
    else if (kind === 'docx') box.innerHTML = '<div class="pvdoc">' + await docxHTML(blob) + '</div>';
    else if (kind === 'img') { const u = URL.createObjectURL(blob); box.innerHTML = '<img class="pvpage" src="' + u + '" alt="">'; }
    else box.innerHTML = '<p class="muted small" style="margin:0">Δεν υπάρχει προεπισκόπηση για αυτόν τον τύπο αρχείου (παλιό .doc). Πάτα «Άνοιγμα» ή «Λήψη».</p>';
    return true;
  } catch (e) {
    box.innerHTML = '<p class="muted small" style="margin:0">Δεν ήταν δυνατή η προεπισκόπηση σε αυτή τη συσκευή. Το αρχείο είναι αποθηκευμένο· πάτα «Άνοιγμα» ή «Λήψη».</p>';
    return false;
  }
}
async function hydratePreviews() {
  for (const box of document.querySelectorAll('#app [data-pv]')) {
    if (box.dataset.done) continue; box.dataset.done = '1';
    const id = box.dataset.pv, key = id + (box.dataset.all ? ':all' : '');
    if (PV.has(key)) { box.innerHTML = ''; box.appendChild(PV.get(key)); continue; }
    const meta = S.files.find(f => f.id === id), blob = meta && await idb.get(id);
    if (!meta || !blob) { box.innerHTML = '<p class="muted small" style="margin:0">Το αρχείο δεν βρέθηκε σε αυτή τη συσκευή.</p>'; continue; }
    const inner = document.createElement('div'); box.innerHTML = ''; box.appendChild(inner);
    inner.innerHTML = '<p class="muted small" style="margin:0">Φόρτωση προεπισκόπησης…</p>';
    if (await fillPreview(inner, blob, kindOfMeta(meta), !!box.dataset.all)) PV.set(key, inner);
  }
}
function forgetPreview(id) { PV.delete(id); PV.delete(id + ':all'); }

/* Πλήρης προβολή αρχείου (όλες οι σελίδες) — αντικαθιστά το απλό «Άνοιγμα», που στο Android δεν εμφανίζει PDF μέσα στην εφαρμογή */
A['open-file'] = async el => {
  const meta = S.files.find(f => f.id === el.dataset.id), blob = await idb.get(el.dataset.id);
  if (!meta || !blob) return openModal('<p>Το αρχείο δεν βρέθηκε σε αυτή τη συσκευή.</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
  const url = URL.createObjectURL(blob);
  openModal('<div class="mbody"><h2 style="overflow-wrap:anywhere">' + fileIcon(meta) + esc(meta.name) + '</h2><div class="pv" id="pv-full"><p class="muted small">Φόρτωση…</p></div></div>' +
    '<div class="mbar"><a class="btn pri" href="' + url + '" target="_blank" rel="noopener">Άνοιγμα σε άλλη εφαρμογή</a><a class="btn" href="' + url + '" download="' + esc(meta.name) + '">Λήψη</a><button class="full2" data-act="close-modal">Κλείσιμο</button></div>', true);
  const box = $('#pv-full'); if (box) fillPreview(box, blob, kindOfMeta(meta), true);
};
