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
let ZOOM = { z: 1, blob: null, kind: '' };
async function renderZoom() {
  const box = $('#pv-full'); if (!box) return;
  const lab = $('#zlab'); if (lab) lab.textContent = Math.round(ZOOM.z * 100) + '%';
  const base = Math.max(240, ($('#modal .mbody') || box).clientWidth - 4);
  box.style.width = ''; box.innerHTML = '<p class="muted small">Φόρτωση…</p>';
  const inner = document.createElement('div'); inner.style.width = Math.round(base * ZOOM.z) + 'px';
  if (ZOOM.kind === 'pdf') { const tmp = document.createElement('div'); tmp.style.width = inner.style.width; document.body.appendChild(tmp); tmp.style.position = 'absolute'; tmp.style.left = '-99999px';
    try { await renderPdfInto(ZOOM.blob, tmp, 0); } catch (e) { tmp.innerHTML = '<p class="muted small">Δεν ήταν δυνατή η προβολή. Πάτα «Άνοιγμα σε άλλη εφαρμογή».</p>'; }
    tmp.remove(); tmp.style.position = ''; tmp.style.left = ''; inner.appendChild(tmp); }
  else { await fillPreview(inner, ZOOM.blob, ZOOM.kind, true); if (ZOOM.kind === 'docx') inner.style.fontSize = (ZOOM.z * 100) + '%'; }
  box.innerHTML = ''; box.appendChild(inner);
}
A['zoom'] = el => { const d = +el.dataset.d; ZOOM.z = d === 0 ? 1 : Math.min(4, Math.max(1, ZOOM.z + d * 0.5)); renderZoom(); };
/* Πλήρης προβολή αρχείου με ζουμ (όλες οι σελίδες) — στο Android το PDF δεν εμφανίζεται αλλιώς μέσα στην εφαρμογή */
A['open-file'] = async el => {
  const meta = S.files.find(f => f.id === el.dataset.id), blob = await idb.get(el.dataset.id);
  if (!meta || !blob) return openModal('<p>Το αρχείο δεν βρέθηκε σε αυτή τη συσκευή.</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
  const url = URL.createObjectURL(blob), kind = kindOfMeta(meta);
  ZOOM = { z: 1, blob, kind };
  openModal('<div class="mbody"><h2 style="overflow-wrap:anywhere">' + fileIcon(meta) + esc(meta.name) + '</h2>' +
    (kind === 'doc' ? '' : '<div class="zbar"><button data-act="zoom" data-d="-1" aria-label="Σμίκρυνση">−</button><button data-act="zoom" data-d="0" id="zlab" aria-label="Επαναφορά">100%</button><button data-act="zoom" data-d="1" aria-label="Μεγέθυνση">＋</button></div>') +
    '<div class="pv" id="pv-full"><p class="muted small">Φόρτωση…</p></div></div>' +
    '<div class="mbar"><a class="btn pri" href="' + url + '" target="_blank" rel="noopener">Άνοιγμα σε άλλη εφαρμογή</a><a class="btn" href="' + url + '" download="' + esc(meta.name) + '">Λήψη</a><button class="full2" data-act="close-modal">Κλείσιμο</button></div>', true);
  renderZoom();
};

/* =====================  Ανάγνωση κειμένου εγγράφου (για αυτόματη συμπλήρωση)  ===================== */
// Επιστρέφει τις γραμμές κειμένου του PDF (ανασύνθεση από τις θέσεις των λέξεων) ή του Word. Σαρωμένα PDF (εικόνα) δεν έχουν κείμενο.
async function docLines(blob, kind) {
  if (kind === 'pdf') {
    const lib = await loadPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', location.href).href }).promise;
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 6); i++) {
      const tc = await (await doc.getPage(i)).getTextContent(), rows = [];
      tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = it.transform[5], x = it.transform[4]; let r = rows.find(r => Math.abs(r.y - y) < 3); if (!r) rows.push(r = { y, it: [] }); r.it.push({ x, s: it.str }); });
      rows.sort((a, b) => b.y - a.y).forEach(r => out.push(r.it.sort((a, b) => a.x - b.x).map(t => t.s).join(' ').replace(/\s+/g, ' ').trim()));
    }
    doc.destroy(); return out;
  }
  if (kind === 'docx') {
    const d = document.createElement('div'); d.innerHTML = await docxHTML(blob);
    const out = []; d.querySelectorAll('p, tr').forEach(n => { if (n.closest('tr') && n.tagName === 'P') return; out.push(n.tagName === 'TR' ? [...n.cells].map(c => c.textContent).join('  ') : n.textContent); });
    return out.flatMap(l => l.split('\n')).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }
  return [];
}
const normG = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); // χωρίς τόνους, κεφαλαία

/* Τιμές σύστασης σώματος από το κείμενο. Ελέγχονται όρια και συνέπεια· ό,τι δεν είναι σίγουρο μένει κενό. */
function parseBody(lines) {
  const L = lines.map(normG), num = s => parseFloat(s.replace(',', '.'));
  const NUM = /(\d{1,3}(?:[.,]\d{1,2})?)/g;
  function find(labels, lo, hi, opts = {}) {
    for (let i = 0; i < L.length; i++) {
      for (const lb of labels) {
        const m = lb.exec(L[i]); if (!m) continue;
        const before = L[i].slice(0, m.index);
        if (opts.not && opts.not.test(before + m[0] + L[i].slice(m.index + m[0].length, m.index + m[0].length + 8))) continue;
        const rest = [L[i].slice(m.index + m[0].length), L[i + 1] || ''];
        for (const r of rest) { let x; NUM.lastIndex = 0; while ((x = NUM.exec(r))) { const v = num(x[1]); if (v >= lo && v <= hi) return v; if (x.index > 40) break; } if (opts.sameLine) break; }
      }
    }
    return null;
  }
  const v = {
    weight: find([/(?:^|[^Α-Ω])ΒΑΡΟΣ(?![Α-Ω])/, /\bWEIGHT\b/, /\bPESO\b/], 20, 400, { not: /(ΣΤΟΧ|TARGET|CONTROL|ΕΛΕΓΧ|IDEAL|ΙΔΑΝ|LEAN|ΑΛΙΠ|FAT FREE|\bFFM)/ }),
    fat: find([/ΠΟΣΟΣΤΟ\s+(ΣΩΜΑΤΙΚΟΥ\s+)?ΛΙΠΟΥΣ/, /ΛΙΠΟΣ\s*\(?%/, /%\s*ΛΙΠΟΥΣ/, /\bPBF\b/, /PERCENT\s+BODY\s+FAT/, /BODY\s+FAT\s*\(?%/, /\bFAT\s*\(?%/, /\bFAT\s+PERCENT/, /(?:^|[^Α-Ω])ΛΙΠΟΣ(?![Α-Ω])/], 1, 80, { not: /(ΣΠΛΑΧΝ|VISCERAL|ΜΑΖΑ|KG)/ }),
    fm: find([/ΛΙΠΩΔΗΣ\s+ΜΑΖΑ/, /ΜΑΖΑ\s+ΛΙΠΟΥΣ/, /ΣΩΜΑΤΙΚΟ\s+ΛΙΠΟΣ\s*\(?KG/, /BODY\s+FAT\s+MASS/, /\bFAT\s+MASS\b/, /\bBFM\b/], 1, 250, { not: /(FREE|ΑΛΙΠ)/ }),
    muscle: find([/ΣΚΕΛΕΤΙΚΗ\s+ΜΥ[ΙΪ]ΚΗ\s+ΜΑΖΑ/, /SKELETAL\s+MUSCLE\s+MASS/, /\bSMM\b/, /ΜΥ[ΙΪ]ΚΗ\s+ΜΑΖΑ/, /\bMUSCLE\s+MASS\b/], 5, 200),
    tbw: find([/ΣΥΝΟΛΙΚΟ\s+ΝΕΡΟ(\s+ΣΩΜΑΤΟΣ)?/, /TOTAL\s+BODY\s+WATER/, /\bTBW\b(?!\s*%)/, /ΝΕΡΟ\s+ΣΩΜΑΤΟΣ/], 10, 150, { not: /%/ }),
    bmi: find([/\bBMI\b/, /(?:^|[^Α-Ω])ΔΜΣ(?![Α-Ω])/, /ΔΕΙΚΤΗΣ\s+ΜΑΖΑΣ\s+ΣΩΜΑΤΟΣ/], 10, 70),
    height: find([/(?:^|[^Α-Ω])ΥΨΟΣ(?![Α-Ω])/, /\bHEIGHT\b/], 100, 230)
  };
  // έλεγχοι συνέπειας: ό,τι αντιφάσκει απορρίπτεται, ώστε να μη μπει λάθος τιμή
  if (v.weight != null) {
    if (v.muscle != null && v.muscle >= v.weight) v.muscle = null;
    if (v.tbw != null && v.tbw >= v.weight) v.tbw = null;
    if (v.fm != null && v.fm >= v.weight) v.fm = null;
    if (v.fm != null && v.fat != null && Math.abs(v.weight * v.fat / 100 - v.fm) > Math.max(1.5, v.fm * 0.08)) v.fat = v.fm = null;
    if (v.bmi != null && v.height && Math.abs(v.weight / Math.pow(v.height / 100, 2) - v.bmi) > 1) v.bmi = null;
  }
  // ημερομηνία μέτρησης
  let date = null;
  for (const l of lines) {
    const m = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(l) || /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(l); if (!m) continue;
    const [y, mo, d] = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]], k = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    if (validDate(k) && k <= todayKey() && k >= addDays(todayKey(), -400)) { date = k; break; }
  }
  // ονοματεπώνυμο
  let name = null;
  for (let i = 0; i < lines.length && !name; i++) {
    const n = normG(lines[i]), m = /(ΟΝΟΜΑΤΕΠΩΝΥΜΟ|ΟΝΟΜΑ\s*(?:ΚΑΙ\s*|&\s*|\/\s*)?ΕΠΩΝΥΜΟ|ΕΠΩΝΥΜΟ\s*(?:ΚΑΙ\s*|&\s*|\/\s*)?ΟΝΟΜΑ|ΟΝΟΜΑ|\bNAME\b|\bPATIENT\b|\bCLIENT\b|ΠΕΛΑΤΗΣ)\s*[:：]?\s*/.exec(n);
    if (!m) continue;
    let rest = lines[i].slice(m.index + m[0].length); // ίδιες θέσεις χαρακτήρων: το NFD/κεφαλαία δεν αλλάζει το μήκος των ελληνικών/λατινικών
    if (!rest.trim()) rest = lines[i + 1] || '';
    const words = [];
    for (const w of rest.trim().split(/\s+/)) { // παίρνουμε μόνο τις συνεχόμενες λέξεις-ονόματα, μέχρι το επόμενο πεδίο
      if (!/^[A-Za-zΑ-Ωα-ωΆ-Ώά-ώΪΫϊϋΐΰ'’-]{2,}$/.test(w) || /^(ID|AGE|ΗΛΙΚΙΑ|ΦΥΛΟ|GENDER|SEX|MALE|FEMALE|ΑΝΔΡΑΣ|ΓΥΝΑΙΚΑ|HEIGHT|ΥΨΟΣ|DATE|ΗΜΕΡΟΜΗΝΙΑ|TEST|ΕΤΩΝ|ΕΤΗ|CM|KG|ΒΑΡΟΣ|WEIGHT)$/.test(normG(w))) break;
      words.push(w); if (words.length === 4) break;
    }
    if (words.length >= 2 || (words.length === 1 && words[0].length >= 3)) name = words.join(' ');
  }
  return { v, date, name };
}

/* Πόσες ημέρες έχει το διαιτολόγιο (π.χ. «1Η ΗΜΕΡΑ … 6Η ΗΜΕΡΑ», «Ημέρα 6», «Δευτέρα … Σάββατο») */
function parseDietDays(lines) {
  const T = normG(lines.join('\n'));
  let mx = 0, m; const re = /(?:\b(\d{1,2})\s*(?:Η|ΗΣ|ST|ND|RD|TH)?\s*ΗΜΕΡΑ|ΗΜΕΡΑ\s*(\d{1,2})\b|\bDAY\s*(\d{1,2})\b)/g;
  while ((m = re.exec(T))) { const n = +(m[1] || m[2] || m[3]); if (n >= 1 && n <= 10 && n > mx) mx = n; }
  const words = [['1Η', 'ΠΡΩΤΗ'], ['2Η', 'ΔΕΥΤΕΡΗ'], ['3Η', 'ΤΡΙΤΗ'], ['4Η', 'ΤΕΤΑΡΤΗ'], ['5Η', 'ΠΕΜΠΤΗ'], ['6Η', 'ΕΚΤΗ'], ['7Η', 'ΕΒΔΟΜΗ']];
  words.forEach(([, w], i) => { if (new RegExp('(?:^|[^Α-Ω])' + w + '\\s+ΗΜΕΡΑ').test(T) && i + 1 > mx) mx = i + 1; });
  if (!mx) { const wd = ['ΔΕΥΤΕΡΑ', 'ΤΡΙΤΗ', 'ΤΕΤΑΡΤΗ', 'ΠΕΜΠΤΗ', 'ΠΑΡΑΣΚΕΥΗ', 'ΣΑΒΒΑΤΟ', 'ΚΥΡΙΑΚΗ'].filter(w => new RegExp('(?:^|[^Α-Ω])' + w + '(?![Α-Ω])').test(T)).length; if (wd >= 3) mx = wd; }
  return mx >= 2 ? mx : null;
}

/* =====================  Ανάλυση Tanita (Soma Software): είναι εικόνα, όχι κείμενο → αναγνώριση χαρακτήρων (OCR) στη συσκευή  =====================
   Η εκτύπωση έχει πάντα την ίδια διάταξη, οπότε διαβάζονται μόνο τα κουτάκια με τις τιμές. Κάθε τιμή διαβάζεται από δύο σημεία όπου υπάρχει
   (π.χ. πίνακας και διάγραμμα) και ελέγχεται η συνέπεια (λιπώδης μάζα = βάρος × λίπος %, ΔΜΣ = βάρος / ύψος²). Ό,τι δεν είναι σίγουρο μένει κενό. */
let tessP = null;
function loadTesseract() {
  if (tessP) return tessP;
  tessP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); })
    .then(() => Tesseract.createWorker('ell', 1, {
      workerPath: new URL('vendor/tesseract/worker.min.js', location.href).href, corePath: new URL('vendor/tesseract/core/', location.href).href,
      langPath: new URL('vendor/tesseract/lang', location.href).href, workerBlobURL: false, gzip: true, cacheMethod: 'none'
    })).catch(e => { tessP = null; throw e; });
  return tessP;
}
// κουτάκια ως κλάσματα της σελίδας A4 (μετρημένα στην εκτύπωση Soma Software / Tanita MC-780)
const TANITA = {
  name: [85, 142, 345, 174], height: [466, 182, 498, 208], date: [555, 163, 712, 191],
  weight: [130, 308, 186, 336], fat: [130, 342, 186, 370], fm: [130, 376, 186, 404], muscle: [130, 408, 186, 436], bmi: [130, 475, 186, 503], tbw: [115, 575, 169, 598],
  p_fm: [553, 313, 598, 334], p_weight: [472, 500, 518, 522], p_muscle: [632, 500, 678, 522], p_tbw: [713, 500, 759, 522]
};
async function pageCanvas(blob, width) {
  const lib = await loadPdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const page = await doc.getPage(1), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: width / vp0.width });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise; doc.destroy(); return c;
}
function cropBin(src, box, k = 2, thr = 150) { // αποκοπή, μεγέθυνση, γκρι και κατώφλι, λευκό περιθώριο
  const sc = src.width / 909, [a, b, c, d] = box.map(v => Math.round(v * sc)), w = c - a, h = d - b, P = 16;
  const o = document.createElement('canvas'); o.width = w * k + P * 2; o.height = h * k + P * 2;
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.imageSmoothingQuality = 'high';
  x.drawImage(src, a, b, w, h, P, P, w * k, h * k);
  const im = x.getImageData(0, 0, o.width, o.height), p = im.data;
  for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2], v = g < thr ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; }
  x.putImageData(im, 0, 0); return o;
}
async function ocrTanita(blob, onStep) {
  onStep && onStep('Φόρτωση αναγνώρισης κειμένου (μόνο την πρώτη φορά, ~5 MB)…');
  const W = await loadTesseract(), pg = await pageCanvas(blob, 1818);
  if (Math.abs(pg.height / pg.width - 842 / 595) > 0.03) return null; // όχι A4 κατακόρυφο → άλλη μορφή
  onStep && onStep('Ανάγνωση τιμών από την εικόνα της ανάλυσης…');
  const VAR = [[2, 150], [3, 175], [2, 205]];
  const raw = async (box, wl, k, t) => { await W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: wl }); return ((await W.recognize(cropBin(pg, box, k, t))).data.text || '').replace(/\s/g, ''); };
  // κάθε τιμή διαβάζεται με 3 τρόπους (+ το 2ο σημείο της σελίδας, αν υπάρχει)· κρατάμε μόνο αναγνώσεις με τη σωστή μορφή (π.χ. 67.00)
  async function vote(keys, re, lo, hi, need) {
    const got = [];
    for (const key of keys) for (const [k, t] of VAR) { const m = re.exec(await raw(TANITA[key], '0123456789.,', k, t)); if (m) { const v = parseFloat(m[0].replace(',', '.')); if (v >= lo && v <= hi) got.push(v); } }
    const cnt = {}; got.forEach(v => cnt[v] = (cnt[v] || 0) + 1);
    const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= need ? parseFloat(best[0]) : null;
  }
  const D2 = /^\d{1,3}[.,]\d{2}$/, D1 = /^\d{1,2}[.,]\d$/;
  const v = {
    weight: await vote(['weight', 'p_weight'], D2, 20, 400, 2), fm: await vote(['fm', 'p_fm'], D2, 1, 250, 2),
    muscle: await vote(['muscle', 'p_muscle'], D2, 5, 200, 2), tbw: await vote(['tbw', 'p_tbw'], D2, 10, 150, 2),
    fat: await vote(['fat'], D1, 1, 80, 2), bmi: await vote(['bmi'], D1, 10, 70, 2), height: await vote(['height'], /^\d{3}$/, 100, 230, 2)
  };
  // έλεγχοι συνέπειας
  if (v.weight != null && v.fat != null && v.fm != null && Math.abs(v.weight * v.fat / 100 - v.fm) > 0.35) v.fat = v.fm = null;
  if (v.weight != null && v.height && v.bmi != null && Math.abs(v.weight / Math.pow(v.height / 100, 2) - v.bmi) > 0.3) v.bmi = null;
  if (v.weight != null) ['muscle', 'tbw', 'fm'].forEach(k => { if (v[k] != null && v[k] >= v.weight) v[k] = null; });
  await W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789-./' });
  const dateT = ((await W.recognize(cropBin(pg, TANITA.date))).data.text || '').replace(/\s/g, '');
  await W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' });
  const nameT = ((await W.recognize(cropBin(pg, TANITA.name))).data.text || '').trim();
  const dm = /(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(dateT), dk = dm ? dm[3] + '-' + dm[2].padStart(2, '0') + '-' + dm[1].padStart(2, '0') : null;
  const words = nameT.split(/\s+/).filter(w => /^[A-Za-zΑ-Ωα-ωΆ-Ώά-ώΪΫϊϋΐΰ'’-]{2,}$/.test(w));
  return { v, date: dk && validDate(dk) && dk <= todayKey() ? dk : null, name: words.length >= 2 ? words.slice(0, 4).join(' ') : null, ocr: true };
}

/* =====================  Διαιτολόγιο → πίνακας γευμάτων × ημερών  =====================
   Βρίσκει τη γραμμή με τις ημέρες («1η ημέρα … 6η ημέρα»), τις στήλες κάτω από αυτές και τα γεύματα στην αριστερή στήλη
   (και όταν είναι γραμμένα κάθετα). Οι «Παρατηρήσεις» δεξιά γίνονται οδηγίες. Αν κάτι δεν βγαίνει με σιγουριά, επιστρέφει null. */
const DAY_RE = /^(\d{1,2})\s*(?:Η|ΗΣ)?\s*ΗΜΕΡΑ(?![Α-Ω])|^ΗΜΕΡΑ\s*(\d{1,2})(?!\d)/;
async function pdfItems(blob) {
  const lib = await loadPdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    pages.push(tc.items.filter(it => it.str && it.str.trim()).map(it => { const [a, b, , d, x, y] = it.transform, rot = Math.abs(b) > Math.abs(a); return { x, y, w: it.width, h: rot ? Math.abs(b) : Math.abs(d) || 10, rot, s: it.str }; }));
  }
  doc.destroy(); return pages;
}
function joinRun(items) { // λέξεις της ίδιας γραμμής: κενό μόνο όπου υπάρχει απόσταση
  let out = '', end = null;
  items.sort((a, b) => a.x - b.x).forEach(it => { if (end != null && it.x - end > 1.2 && !/\s$/.test(out) && !/^\s/.test(it.s)) out += ' '; out += it.s; end = it.x + it.w; });
  return out.replace(/\s+/g, ' ').trim();
}
function linesOf(items, tol = 3) {
  const rows = []; items.forEach(it => { let r = rows.find(r => Math.abs(r.y - it.y) < tol); if (!r) rows.push(r = { y: it.y, it: [] }); r.it.push(it); });
  return rows.sort((a, b) => b.y - a.y).map(r => ({ y: r.y, t: joinRun(r.it), it: r.it }));
}
function parseDietPage(items) {
  const flat = items.filter(i => !i.rot);
  // 1. γραμμή επικεφαλίδας με ≥2 ημέρες
  let head = null;
  for (const L of linesOf(flat)) {
    const groups = []; L.it.sort((a, b) => a.x - b.x).forEach(it => { const g = groups[groups.length - 1]; if (g && it.x - (g.x1) < 10) { g.it.push(it); g.x1 = it.x + it.w; } else groups.push({ x0: it.x, x1: it.x + it.w, it: [it] }); });
    const days = groups.map(g => { const t = joinRun(g.it), m = DAY_RE.exec(normG(t)); return m ? { n: +(m[1] || m[2]), t, c: (g.x0 + g.x1) / 2, note: (/\(([^)]*)\)/.exec(t) || [])[1] || '' } : null; }).filter(Boolean);
    if (days.length >= 2 && days.every((d, i) => d.n === i + 1)) { head = { y: L.y, days }; break; }
  }
  if (!head) return null;
  const C = head.days.map(d => d.c), n = C.length, step = (C[n - 1] - C[0]) / (n - 1);
  const left = C[0] - step / 2, right = C[n - 1] + step / 2, colOf = x => { for (let j = 0; j < n; j++) { const lo = j ? (C[j - 1] + C[j]) / 2 : left, hi = j < n - 1 ? (C[j] + C[j + 1]) / 2 : right; if (x >= lo && x < hi) return j; } return -1; };
  const below = items.filter(i => i.y < head.y - 2);
  // 2. ετικέτες γευμάτων (αριστερά από την 1η στήλη), οριζόντιες ή κάθετες· ενώνονται τα συνεχόμενα κομμάτια
  const labs = below.filter(i => i.x + (i.rot ? 0 : i.w) <= left + 2 && i.x < left).map(i => ({ ...i, y0: i.rot ? i.y : i.y - 2, y1: i.rot ? i.y + i.w : i.y + i.h }));
  labs.sort((a, b) => b.y1 - a.y1);
  const meals = [];
  labs.forEach(l => { const m = meals[meals.length - 1]; if (m && (l.rot ? (m.rot && Math.abs(l.x - m.x) < 4 && m.y0 - l.y1 < 4) : (!m.rot && m.y0 - l.y1 < 6))) { m.parts.push(l); m.y0 = Math.min(m.y0, l.y0); } else meals.push({ rot: l.rot, x: l.x, y0: l.y0, y1: l.y1, parts: [l] }); });
  meals.forEach(m => { const ps = m.parts.slice().sort((a, b) => m.rot ? a.y - b.y : b.y - a.y); let t = '', end = null; ps.forEach(p => { const st = m.rot ? p.y : -p.y; if (end != null && st - end > 1.5 && !/\s$/.test(t)) t += ' '; t += p.s; end = m.rot ? p.y + p.w : -p.y + 1; }); m.name = t.replace(/\s+/g, ' ').trim(); });
  const M = meals.filter(m => m.name && /[A-Za-zΑ-Ωα-ωά-ώ]/.test(m.name));
  if (!M.length) return null;
  // 3. κείμενο κελιών: ανά στήλη, γραμμές → μπλοκ (κενό > 1,7 γραμμές) → στο γεύμα που είναι πιο κοντά κάθετα
  const cells = M.map(() => Array(n).fill(''));
  for (let j = 0; j < n; j++) {
    const ls = linesOf(below.filter(i => !i.rot && i.x >= left && colOf(i.x + i.w / 2) === j)), blocks = [];
    ls.forEach(L => { const b = blocks[blocks.length - 1]; if (b && b.yb - L.y < 20) { b.ls.push(L); b.yb = L.y; } else blocks.push({ yt: L.y, yb: L.y, ls: [L] }); });
    blocks.forEach(b => {
      const lo = b.yb - 2, hi = b.yt + 10, dist = m => Math.max(0, m.y0 - hi, lo - m.y1);
      let best = -1, bd = 1e9; M.forEach((m, i) => { const d = dist(m); if (d < bd) { bd = d; best = i; } });
      if (best >= 0 && bd < 60) cells[best][j] = (cells[best][j] + ' ' + b.ls.map(L => L.t).join(' ')).replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').replace(/(\d)\s*-\s*(\d)/g, '$1-$2').trim();
    });
  }
  // 4. παρατηρήσεις (δεξιά από τον πίνακα, μετά τη λέξη «Παρατηρήσεις»)
  const side = linesOf(items.filter(i => !i.rot && i.x >= right - 2), 4);
  const pi = side.findIndex(L => /ΠΑΡΑΤΗΡΗΣ|ΟΔΗΓΙΕΣ|ΣΗΜΕΙΩΣΕΙΣ/.test(normG(L.t)));
  let instr = '';
  if (pi >= 0) side.slice(pi + 1).forEach(L => { const t = L.t.replace(/^[•●▪-]\s*/, ''); instr += /^[•●▪]/.test(L.t) ? (instr ? '\n' : '') + '• ' + t : (instr ? ' ' : '') + t; });
  // όνομα πελάτη: η γραμμή πάνω από μια ημερομηνία, στο πλαϊνό πλαίσιο
  let name = null; const di = side.findIndex(L => /\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}\b/.test(L.t.replace(/\s/g, '')));
  if (di > 0 && /^[A-Za-zΑ-Ωα-ωΆ-Ώά-ώ'’-]+(\s+[A-Za-zΑ-Ωα-ωΆ-Ώά-ώ'’-]+){1,3}$/.test(side[di - 1].t)) name = side[di - 1].t;
  const used = cells.map(r => r.some(Boolean));
  const meals2 = M.map((m, i) => ({ name: m.name, cells: cells[i] })).filter((m, i) => used[i]);
  if (meals2.length < 2 || meals2.reduce((s, m) => s + m.cells.filter(Boolean).length, 0) < n) return null;
  return { days: head.days.map(d => d.note ? '(' + d.note + ')' : ''), meals: meals2, instr: instr.trim(), name };
}
async function parseDietTable(blob, kind) {
  if (kind === 'pdf') { for (const pg of await pdfItems(blob)) { const r = parseDietPage(pg); if (r) return r; } return null; }
  if (kind === 'docx') { // πίνακας Word: 1η γραμμή = ημέρες, 1η στήλη = γεύματα
    const d = document.createElement('div'); d.innerHTML = await docxHTML(blob);
    for (const t of d.querySelectorAll('table')) {
      const rows = [...t.rows].map(r => [...r.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim()));
      const hi = rows.findIndex(r => r.filter(c => DAY_RE.test(normG(c))).length >= 2); if (hi < 0) continue;
      const cols = rows[hi].map((c, j) => DAY_RE.test(normG(c)) ? j : -1).filter(j => j >= 0);
      const meals = rows.slice(hi + 1).filter(r => r[0] && cols.some(j => r[j])).map(r => ({ name: r[0], cells: cols.map(j => r[j] || '') }));
      if (meals.length >= 2) return { days: cols.map(j => (/\(([^)]*)\)/.exec(rows[hi][j]) || [])[1] ? '(' + /\(([^)]*)\)/.exec(rows[hi][j])[1] + ')' : ''), meals, instr: '', name: null };
    }
  }
  return null;
}
