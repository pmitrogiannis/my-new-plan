'use strict';
/* =====================  Αντίγραφο ασφαλείας (κρυπτογραφημένο), επαναφορά, διαγραφή, απόρρητο, ιστορικό αναφορών  ===================== */

const BK = { app: 'selfmic-backup', enc: 'selfmic-backup-enc', v: 3, iter: 600000, minPw: 8, maxBytes: 300 * 1024 * 1024 };

/* ---------- βοηθητικά base64 / κρυπτογράφηση ---------- */
function bytesToB64(bytes) { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); }
function b64ToBytes(b) { const bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
async function blobToB64(blob) { return bytesToB64(new Uint8Array(await blob.arrayBuffer())); }
const cryptoOK = () => !!(window.crypto && crypto.subtle && window.isSecureContext !== false);
async function deriveKey(pw, salt, iter) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const AAD = new TextEncoder().encode('selfmic-backup-enc|1');
async function encryptBackup(plainBytes, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), key = await deriveKey(pw, salt, BK.iter);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, plainBytes));
  return { app: BK.enc, v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: BK.iter, salt: bytesToB64(salt), iv: bytesToB64(iv), created: new Date().toISOString(), ct: bytesToB64(ct) };
}
async function decryptBackup(env, pw) {
  const iter = env.iter; if (!Number.isInteger(iter) || iter < 100000 || iter > 5000000) throw new Error('bad-params');
  const key = await deriveKey(pw, b64ToBytes(env.salt), iter);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv), additionalData: AAD }, key, b64ToBytes(env.ct)));
}

/* ---------- παράθυρο κωδικού ---------- */
function askPassword(confirmIt, text) {
  return new Promise(res => {
    openModal('<h2>' + (confirmIt ? 'Κωδικός για το αντίγραφο' : 'Κωδικός αντιγράφου') + '</h2><p class="muted small">' + esc(text) + '</p>' +
      '<label for="pw1">Κωδικός' + (confirmIt ? ' (τουλάχιστον ' + BK.minPw + ' χαρακτήρες)' : '') + '</label><input type="password" id="pw1" autocomplete="off" autocapitalize="off" spellcheck="false">' +
      (confirmIt ? '<label for="pw2">Επανάληψη κωδικού</label><input type="password" id="pw2" autocomplete="off" autocapitalize="off" spellcheck="false">' : '') +
      '<div id="pwerr" class="small" style="color:var(--warn);min-height:1.2em;margin-top:6px" role="alert"></div>' +
      '<div class="row" style="margin-top:8px"><button class="grow" id="pwNo">Άκυρο</button><button class="grow pri" id="pwYes">Συνέχεια</button></div>');
    $('#pwNo').onclick = () => { closeModal(); res(null); };
    $('#pwYes').onclick = () => {
      const a = $('#pw1').value, b = confirmIt ? $('#pw2').value : a;
      if (confirmIt && a.length < BK.minPw) return ($('#pwerr').textContent = 'Ο κωδικός πρέπει να έχει τουλάχιστον ' + BK.minPw + ' χαρακτήρες.');
      if (!a) return ($('#pwerr').textContent = 'Γράψε τον κωδικό.');
      if (a !== b) return ($('#pwerr').textContent = 'Οι δύο κωδικοί δεν ταιριάζουν.');
      closeModal(); res(a);
    };
    setTimeout(() => { const e = $('#pw1'); if (e) e.focus(); }, 50);
  });
}

/* ---------- εξαγωγή ---------- */
async function collectBackup() {
  const files = {}, reports = {};
  for (const f of S.files) { const b = await idb.get(f.id); if (b) files[f.id] = { type: b.type || f.type, data: await blobToB64(b) }; }
  for (const r of S.reports) { const b = await idb.get(r.id); if (b) reports[r.id] = { type: 'application/pdf', data: await blobToB64(b) }; }
  return { app: BK.app, v: BK.v, created: new Date().toISOString(), state: S, files, reports };
}
A.export = async function () {
  if (!cryptoOK()) return toast('Η κρυπτογράφηση δεν υποστηρίζεται σε αυτό το περιβάλλον. Το αντίγραφο δεν δημιουργήθηκε.');
  const pw = await askPassword(true, 'Το αντίγραφο θα κρυπτογραφηθεί με αυτόν τον κωδικό. Ο κωδικός δεν αποθηκεύεται πουθενά και δεν μπορεί να ανακτηθεί: αν τον χάσεις, το αντίγραφο ΔΕΝ μπορεί να ανοιχτεί. Σημείωσέ τον σε ασφαλές μέρος.');
  if (!pw) return;
  toast('Κρυπτογράφηση…');
  try {
    const payload = await collectBackup();
    const env = await encryptBackup(new TextEncoder().encode(JSON.stringify(payload)), pw);
    download('selfMIC_Backup_' + todayKey() + '.json', JSON.stringify(env), 'application/json');
    S.settings.lastBackup = todayKey(); save(); render(true);
    toast('Ξεκίνησε η αποθήκευση του αντιγράφου. Έλεγξε τα Αρχεία ή τις Λήψεις και φύλαξέ το σε ασφαλές μέρος.');
  } catch (e) { toast('Δεν ήταν δυνατή η δημιουργία του αντιγράφου.'); }
};

/* ---------- επαναφορά ---------- */
function restoreError(msg) { errorModal('Η επαναφορά δεν έγινε', [msg]); }
async function restoreFile(el) {
  const file = el.files[0]; el.value = ''; if (!file) return;
  if (file.size > BK.maxBytes) return restoreError('Το αρχείο είναι πολύ μεγάλο.');
  let o; try { o = JSON.parse(await file.text()); } catch (e) { return restoreError('Το αρχείο δεν είναι έγκυρο αντίγραφο ασφαλείας.'); }
  if (o && o.app === 'programma-mou-package') return toast('Αυτό είναι πρόγραμμα από το γραφείο. Εισήγαγέ το από την καρτέλα «Πρόγραμμα».');
  if (o && o.app === BK.enc) {
    if (o.v !== 1 || o.alg !== 'AES-256-GCM' || o.kdf !== 'PBKDF2-SHA256' || typeof o.ct !== 'string' || typeof o.salt !== 'string' || typeof o.iv !== 'string') return restoreError('Μη υποστηριζόμενη μορφή κρυπτογραφημένου αντιγράφου.');
    if (!cryptoOK()) return restoreError('Η αποκρυπτογράφηση δεν υποστηρίζεται σε αυτό το περιβάλλον.');
    const pw = await askPassword(false, 'Γράψε τον κωδικό που όρισες όταν δημιούργησες το αντίγραφο.'); if (!pw) return;
    toast('Αποκρυπτογράφηση…');
    try { o = JSON.parse(new TextDecoder().decode(await decryptBackup(o, pw))); } catch (e) { return restoreError('Λάθος κωδικός ή κατεστραμμένο αρχείο. Δεν άλλαξε τίποτα στα δεδομένα σου.'); }
  }
  let state, filesIn = {}, reportsIn = {}, created = '';
  if (o && o.app === BK.app) {
    if (!Number.isInteger(o.v) || o.v > BK.v) return restoreError('Το αντίγραφο προέρχεται από νεότερη έκδοση της εφαρμογής. Ενημέρωσε την εφαρμογή και δοκίμασε ξανά.');
    state = o.state; filesIn = o.files || {}; reportsIn = o.reports || {}; created = o.created || '';
  } else if (o && o.app === 'programma-mou' && o.state) { // παλαιό (μη κρυπτογραφημένο) αντίγραφο
    state = o.state; created = '';
    Object.entries(o.files || {}).forEach(([id, d]) => { filesIn[id] = typeof d === 'string' ? { data: d } : d; });
  } else return restoreError('Το αρχείο δεν είναι αντίγραφο αυτής της εφαρμογής.');
  if (!state || typeof state !== 'object' || Array.isArray(state) || (state.logs !== undefined && (typeof state.logs !== 'object' || Array.isArray(state.logs)))) return restoreError('Τα δεδομένα του αντιγράφου δεν είναι έγκυρα.');
  if (Number.isInteger(state.v) && state.v > STATE_VERSION) return restoreError('Τα δεδομένα προέρχονται από νεότερη έκδοση.');
  let NS; try { NS = migrate(JSON.parse(JSON.stringify({ ...state, v: state.v || 1 }))); } catch (e) { return restoreError('Τα δεδομένα του αντιγράφου δεν μπορούν να μετατραπούν.'); }
  // έλεγχος ακεραιότητας: κάθε αρχείο/αναφορά που δηλώνεται πρέπει να υπάρχει και να είναι έγκυρο
  const blobs = new Map();
  const grab = async (id, d, kind) => {
    const raw = d && d.data; if (typeof raw !== 'string') return false;
    let blob = null;
    if (raw.indexOf('data:') === 0) blob = dataUrlToBlob(raw);
    else { try { const t = (d.type || (kind === 'rep' ? 'application/pdf' : 'application/octet-stream')); blob = new Blob([b64ToBytes(raw)], { type: t }); } catch (e) { blob = null; } }
    if (!blob) return false;
    if (PKG.types.includes(blob.type) && !await sniffOK(blob)) return false;
    blobs.set(id, blob); return true;
  };
  let missing = 0;
  for (const f of NS.files) { if (!await grab(f.id, filesIn[f.id], 'file')) { missing++; } }
  NS.files = NS.files.filter(f => blobs.has(f.id)); NS.body.forEach(b => { if (b.fileId && !blobs.has(b.fileId)) b.fileId = null; });
  const goodRep = []; for (const r of NS.reports) { if (await grab(r.id, reportsIn[r.id], 'rep')) goodRep.push(r); else missing++; }
  NS.reports = goodRep;
  const nDays = Object.keys(NS.logs).length;
  const proceed = await new Promise(res => {
    openModal('<h2>Επαναφορά αντιγράφου</h2><div class="kv"><span>Δημιουργήθηκε</span><b>' + esc(created ? new Date(created).toLocaleString('el-GR') : 'άγνωστο') + '</b><span>Ημέρες με καταγραφές</span><b>' + nDays + '</b><span>Καταγραφές άσκησης</span><b>' + NS.workouts.length + '</b><span>Μετρήσεις σώματος</span><b>' + NS.body.length + '</b><span>Εκδόσεις διαιτολογίου</span><b>' + NS.plans.length + '</b><span>Αναφορές PDF</span><b>' + NS.reports.length + '</b><span>Αρχεία</span><b>' + NS.files.length + '</b></div>' +
      (missing ? '<div class="banner warn" style="margin-top:10px">Σε ' + missing + ' αρχεία/αναφορές δεν βρέθηκε το περιεχόμενο· θα λείπουν μετά την επαναφορά.</div>' : '') +
      '<p class="muted small" style="margin-top:10px"><b>Θα αντικατασταθούν όσα υπάρχουν τώρα σε αυτή τη συσκευή.</b> Αν δεν έχεις αντίγραφο των τρεχόντων δεδομένων, ακύρωσε και κάνε πρώτα αντίγραφο.</p><div class="row" style="margin-top:10px"><button class="grow" id="rNo">Άκυρο</button><button class="grow pri" id="rYes">Επαναφορά</button></div>');
    $('#rNo').onclick = () => { closeModal(); res(false); }; $('#rYes').onclick = () => { closeModal(); res(true); };
  });
  if (!proceed) return;
  // ατομική εγγραφή: πρώτα τα νέα αρχεία, μετά η κατάσταση· αποτυχία = επιστροφή στα προηγούμενα
  const oldIds = S.files.map(f => f.id).concat(S.reports.map(r => r.id)), oldSnap = JSON.stringify(S);
  for (const [id, b] of blobs) { if (!await idb.put(id, b)) { return restoreError('Δεν υπάρχει αρκετός χώρος αποθήκευσης. Δεν άλλαξε τίποτα στα δεδομένα σου.'); } }
  S = NS; S.settings.lastBackup = S.settings.lastBackup || '';
  if (!save()) { S = migrate(JSON.parse(oldSnap)); save(); return restoreError('Δεν ήταν δυνατή η αποθήκευση. Τα προηγούμενα δεδομένα διατηρήθηκαν.'); }
  for (const id of oldIds) if (!blobs.has(id)) await idb.del(id);
  ui.repFrom = ''; ui.tab = 'today'; ui.day = todayKey(); toast('Έγινε επαναφορά'); render();
}

/* ---------- διαγραφή όλων των τοπικών δεδομένων ---------- */
A.wipe = function () {
  const lb = S.settings.lastBackup;
  openModal('<h2>Διαγραφή όλων των δεδομένων</h2><p>Θα διαγραφούν <b>όλα</b> τα δεδομένα και τα αρχεία της εφαρμογής από αυτή τη συσκευή (καταγραφές, μετρήσεις, προγράμματα, αναφορές, σημειώσεις). Η ενέργεια δεν αναιρείται.</p>' +
    '<p class="muted small">' + (lb ? 'Τελευταία εξαγωγή αντιγράφου: ' + esc(fmtFull(lb)) + '. ' : '<b>Δεν έχεις κάνει ποτέ αντίγραφο ασφαλείας.</b> ') + 'Δεν διαγράφονται αυτόματα PDF, αντίγραφα ασφαλείας ή αρχεία που έχεις ήδη αποθηκεύσει σε Αρχεία/Λήψεις ή έχεις στείλει σε email/Viber· αυτά διαγράφονται μόνο από εσένα.</p>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;color:var(--ink)"><input type="checkbox" id="wchk" style="margin-top:3px;width:20px;height:20px"> Κατάλαβα ότι η διαγραφή δεν αναιρείται.</label>' +
    '<div class="row wrap" style="margin-top:12px"><button class="grow" data-act="close-modal">Άκυρο</button><button class="grow" id="wbk">Κάνε πρώτα αντίγραφο</button><button class="grow pri" id="wgo" disabled>Διαγραφή όλων</button></div>');
  $('#wchk').onchange = e => { $('#wgo').disabled = !e.target.checked; };
  $('#wbk').onclick = () => { closeModal(); A.export(); };
  $('#wgo').onclick = async () => {
    closeModal(); await idb.clear(); try { localStorage.removeItem(KEY); } catch (e) {}
    S = defaults(); save(); ui.repFrom = ''; ui.repTo = ''; ui.tab = 'today'; ui.day = todayKey(); CUR = null; toast('Όλα τα τοπικά δεδομένα διαγράφηκαν'); render();
    if (!S.settings.privacyAck) A.privacy(null, null, true);
  };
};

/* ---------- κάρτα αντιγράφου ασφαλείας ---------- */
function backupCard() {
  const lb = S.settings.lastBackup, days = lb ? Math.round((parseKey(todayKey()) - parseKey(lb)) / 86400000) : null;
  return '<div class="card" id="backup"><h2>Αντίγραφο ασφαλείας</h2><p class="muted small">Τα δεδομένα σου αποθηκεύονται <b>μόνο σε αυτή τη συσκευή</b>. Αν χάσεις ή αλλάξεις κινητό, ή διαγράψεις τα δεδομένα της εφαρμογής, χάνονται. Το αντίγραφο ασφαλείας περιέχει <b>όλα</b> τα δεδομένα, τα αρχεία και τις αναφορές σου, <b>κρυπτογραφημένα με κωδικό που ορίζεις εσύ</b>. Αν χάσεις τον κωδικό, δεν γίνεται επαναφορά. Το PDF της αναφοράς δεν αντικαθιστά το αντίγραφο.</p>' +
    '<p class="small" style="margin:0 0 8px">' + (lb ? 'Τελευταία εξαγωγή αντιγράφου: <b>' + esc(fmtFull(lb)) + '</b>' + (days > 30 ? ' (πριν από ' + days + ' ημέρες)' : '') + '. Η εφαρμογή δεν μπορεί να επιβεβαιώσει ότι το αρχείο αποθηκεύτηκε· έλεγξε τα Αρχεία/Λήψεις.' : '<b>Δεν έχεις κάνει ακόμη αντίγραφο ασφαλείας.</b>') + '</p>' +
    '<div class="row wrap"><button class="grow pri" data-act="export">⬇ Δημιουργία αντιγράφου</button><label class="btn grow">⬆ Επαναφορά<input class="hidden-input" type="file" accept="application/json,.json" data-change="import"></label></div>' +
    '<p class="muted small" id="stor" style="margin:8px 0 0">Έλεγχος χώρου αποθήκευσης…</p>' +
    '<button class="link" data-act="wipe" style="margin-top:4px">Διαγραφή όλων των δεδομένων</button></div>';
}
async function refreshStorageInfo() {
  const el = $('#stor'); if (!el) return;
  let t = '';
  try {
    if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e && e.usage != null) t += 'Χώρος που χρησιμοποιεί η εφαρμογή: ' + nf(e.usage / 1048576, 1) + ' MB' + (e.quota ? ' από περίπου ' + nf(e.quota / 1048576, 0) + ' MB διαθέσιμα' : '') + '. '; }
    if (navigator.storage && navigator.storage.persisted) { const p = await navigator.storage.persisted(); t += 'Μόνιμη αποθήκευση: ' + (p ? 'ενεργή' : 'δεν έχει εξασφαλιστεί (ο περιηγητής μπορεί να διαγράψει δεδομένα σε έλλειψη χώρου)') + '.'; }
  } catch (e) { /* αγνόησε */ }
  const el2 = $('#stor'); if (el2) el2.textContent = t || 'Δεν είναι διαθέσιμες πληροφορίες χώρου σε αυτόν τον περιηγητή.';
}

/* ---------- ιστορικό αναφορών ---------- */
function historyCard() {
  let h = '<div class="card"><h2>Ιστορικό αναφορών</h2>';
  if (!S.reports.length) return h + '<p class="muted small">Οι αναφορές που αποθηκεύεις ή κοινοποιείς εμφανίζονται εδώ και μένουν ως αμετάβλητα αντίγραφα στη συσκευή σου, ακόμη κι αν διορθώσεις αργότερα τις καταγραφές σου.</p></div>';
  S.reports.slice().reverse().forEach(r => {
    h += '<div class="item"><div class="row between"><b>' + esc(fmtShort(r.start) + ' – ' + fmtShort(r.end)) + '</b><span class="muted small">' + esc(r.rid || r.id.slice(-8)) + '</span></div>' +
      '<div class="muted small">Δημιουργήθηκε ' + esc(new Date(r.created).toLocaleString('el-GR')) + ' · ' + nf(r.size / 1024, 0) + ' KB</div>' +
      '<div class="row wrap" style="margin-top:6px"><button data-act="rep-open" data-id="' + esc(r.id) + '">Προβολή</button><button data-act="rep-share" data-id="' + esc(r.id) + '">Κοινοποίηση</button><button data-act="rep-dl" data-id="' + esc(r.id) + '">Αποθήκευση</button><button data-act="rep-del" data-id="' + esc(r.id) + '" aria-label="Διαγραφή από το ιστορικό">🗑</button></div></div>';
  });
  return h + '<p class="muted small" style="margin:8px 0 0">Η διαγραφή από εδώ δεν διαγράφει αντίγραφα που έχεις αποθηκεύσει σε Αρχεία/Λήψεις ή έχεις ήδη στείλει.</p></div>';
}
const repMeta = id => S.reports.find(r => r.id === id);
const repFile = r => 'selfMIC_Report_' + r.start + '_' + r.end + '.pdf';
A['rep-open'] = async el => {
  const r = repMeta(el.dataset.id), b = r && await idb.get(r.id);
  if (!b) return openModal('<p>Το αρχείο της αναφοράς δεν βρέθηκε σε αυτή τη συσκευή.</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
  const url = URL.createObjectURL(b);
  openModal('<h2>Αναφορά ' + esc(r.rid || '') + '</h2><p class="muted small">' + esc(fmtFull(r.start) + ' – ' + fmtFull(r.end)) + '</p><div class="row wrap"><a class="btn pri grow" href="' + url + '" target="_blank" rel="noopener">Άνοιγμα PDF</a><a class="btn grow" href="' + url + '" download="' + esc(repFile(r)) + '">Λήψη</a><button class="grow" data-act="close-modal">Κλείσιμο</button></div>');
};
A['rep-dl'] = async el => { const r = repMeta(el.dataset.id), b = r && await idb.get(r.id); if (!b) return toast('Το αρχείο δεν βρέθηκε'); download(repFile(r), b, 'application/pdf'); toast('Ξεκίνησε η αποθήκευση του PDF. Έλεγξε τα Αρχεία ή τις Λήψεις.'); };
A['rep-share'] = async el => { const r = repMeta(el.dataset.id), b = r && await idb.get(r.id); if (!b) return toast('Το αρχείο δεν βρέθηκε'); await shareBlob(b, repFile(r), 'Κοινοποίηση ' + REPORT_TITLE); };
A['rep-del'] = async el => {
  if (!await confirmBox('Να διαγραφεί αυτή η αναφορά από το ιστορικό της εφαρμογής; Δεν διαγράφονται αντίγραφα που έχεις ήδη αποθηκεύσει ή στείλει αλλού.', 'Διαγραφή')) return;
  await idb.del(el.dataset.id); S.reports = S.reports.filter(r => r.id !== el.dataset.id); save(); render(true);
};

/* ---------- ενημέρωση απορρήτου ---------- */
A.privacy = function (el, ev, first) {
  const contact = [OFFICE.name, OFFICE.email, OFFICE.phone].filter(Boolean);
  openModal('<div class="mbody" style="padding:0"><h2>Ενημέρωση απορρήτου</h2>' +
    '<p>Η εφαρμογή <b>' + esc(APP_NAME) + '</b> σε βοηθά να παρακολουθείς μόνος σου τη διατροφή, την ενυδάτωση και την άσκηση μεταξύ των ραντεβού. Δεν αντικαθιστά την ιατρική ή διατροφική συμβουλή.</p>' +
    '<h3>Τι αποθηκεύεται και πού</h3><p>Όσα καταγράφεις (γεύματα, σχόλια, σημειώσεις, ενυδάτωση, άσκηση), οι μετρήσεις που σου στέλνει το γραφείο, το ραντεβού και οι αναφορές PDF αποθηκεύονται <b>μόνο στη δική σου συσκευή</b>. Δεν υπάρχει λογαριασμός ούτε server της εφαρμογής που να λαμβάνει τα δεδομένα σου. Δεν υπάρχουν διαφημίσεις, στατιστικά χρήσης ή εργαλεία παρακολούθησης.</p>' +
    '<h3>Τι δεν γίνεται</h3><p>Τίποτα δεν στέλνεται αυτόματα στο γραφείο ή σε τρίτους. Ο διαιτολόγος δεν βλέπει όσα καταγράφεις, εκτός αν εσύ ο ίδιος του στείλεις την αναφορά.</p>' +
    '<h3>Όταν στέλνεις αναφορά</h3><p>Η αναφορά περιέχει <b>προσωπικά δεδομένα υγείας</b>. Την κοινοποιείς εσύ, με την υπηρεσία και τον παραλήπτη που επιλέγεις (π.χ. email ή Viber). Από εκεί και πέρα, τα δεδομένα περνούν από την υπηρεσία που διάλεξες και ισχύουν οι όροι της. Ο διαιτολόγος που τα παραλαμβάνει τα επεξεργάζεται για την παρακολούθησή σου.</p>' +
    '<h3>Κίνδυνος απώλειας</h3><p>Επειδή τα δεδομένα είναι μόνο στη συσκευή σου, αν τη χάσεις, την αλλάξεις ή διαγράψεις τα δεδομένα της εφαρμογής, χάνονται. Μπορείς να κάνεις κρυπτογραφημένο αντίγραφο ασφαλείας από την καρτέλα «Ραντεβού». Φύλαξε τον κωδικό: χωρίς αυτόν το αντίγραφο δεν ανοίγει.</p>' +
    '<h3>Διαγραφή και δικαιώματά σου</h3><p>Μπορείς να διαγράψεις όλα τα τοπικά δεδομένα όποτε θες (Ραντεβού → Διαγραφή όλων των δεδομένων). Δεν διαγράφονται αυτόματα PDF, αντίγραφα ή μηνύματα που έχεις ήδη αποθηκεύσει ή στείλει. Για όσα έχει παραλάβει το γραφείο από εσένα (π.χ. αναφορές), μπορείς να ζητήσεις πρόσβαση, διόρθωση ή διαγραφή απευθυνόμενος στο γραφείο.' +
    (contact.length ? '<br><b>Στοιχεία γραφείου:</b> ' + contact.map(esc).join(' · ') : '') + '</p></div>' +
    '<div class="row" style="margin-top:12px">' + (first ? '<button class="pri full" id="pvOk">Κατάλαβα, συνέχεια</button>' : '<button class="full" data-act="close-modal">Κλείσιμο</button>') + '</div>', false);
  if (first) $('#pvOk').onclick = () => { S.settings.privacyAck = todayKey(); save(); closeModal(); };
};

/* ---------- κοινή κοινοποίηση αρχείου ---------- */
async function shareBlob(blob, name, title) { // επιστρέφει true μόνο αν ο χρήστης ολοκλήρωσε την κοινοποίηση μέσω του μενού της συσκευής
  const file = new File([blob], name, { type: blob.type || 'application/pdf' }), what = /\.docx$/.test(name) ? 'Word' : 'PDF';
  if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title, text: title }); return true; }
    catch (e) { if (e && e.name !== 'AbortError') toast('Η κοινοποίηση δεν ολοκληρώθηκε. Δοκίμασε «Αποθήκευση ' + what + '» και στείλ’ το χειροκίνητα.'); return false; }
  }
  toast('Αυτή η συσκευή δεν υποστηρίζει κοινοποίηση αρχείου ' + what + '. Πάτα «Αποθήκευση ' + what + '» και επισύναψέ το σε email ή Viber.'); return false;
}
