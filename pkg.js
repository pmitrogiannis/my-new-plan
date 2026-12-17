'use strict';
/* =====================  Εισαγωγή αρχείου προγράμματος από το γραφείο  =====================
   Έλεγχος δομής/τύπων/ορίων/μεγέθους/έκδοσης → προεπισκόπηση → επιβεβαίωση → ατομική εγγραφή.
   Αν οτιδήποτε αποτύχει πριν ή κατά την εγγραφή, δεν αλλάζει ΤΙΠΟΤΑ στα δεδομένα του πελάτη. */

const PKG = { maxBytes: 40 * 1024 * 1024, maxDays: 31, maxMeals: 12, maxCell: 1500, maxInstr: 6000, maxFile: 15 * 1024 * 1024, types: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'] };
const LIM = { weight: [20, 400], fat: [1, 80], fm: [1, 250], muscle: [5, 200], bmi: [10, 80], tbw: [10, 150], height: [100, 230], water: [10, 90], visceral: [0, 60] };

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d && y >= 2000 && y <= 2100;
}
function validDt(s) { // 'YYYY-MM-DDTHH:MM'
  if (typeof s !== 'string' || !APPT_RE.test(s)) return false;
  const m = APPT_RE.exec(s); return validDate(m[1] + '-' + m[2] + '-' + m[3]) && +m[4] <= 23 && +m[5] <= 59;
}
function dataUrlToBlob(u) { // χωρίς fetch, ώστε να μη χρειάζεται καμία δικτυακή άδεια
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]*)$/.exec(u); if (!m) return null;
  let bin; try { bin = atob(m[2].replace(/\s/g, '')); } catch (e) { return null; }
  const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: m[1] });
}
async function sniffOK(blob) { // ο δηλωμένος τύπος πρέπει να συμφωνεί με το περιεχόμενο
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer()), t = blob.type;
  const is = (...x) => x.every((v, i) => b[i] === v);
  if (t === 'application/pdf') return is(0x25, 0x50, 0x44, 0x46);
  if (t === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return is(0x50, 0x4b, 0x03, 0x04);
  if (t === 'application/msword') return is(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  if (t === 'image/png') return is(0x89, 0x50, 0x4e, 0x47);
  if (t === 'image/jpeg') return is(0xff, 0xd8, 0xff);
  if (t === 'image/gif') return is(0x47, 0x49, 0x46, 0x38);
  if (t === 'image/webp') return is(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45;
  return false;
}
const isStr = (v, max, min = 0) => typeof v === 'string' && v.length <= max && v.length >= min;

function validatePackage(o) {
  const err = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { err: ['Το αρχείο δεν έχει την αναμενόμενη δομή.'] };
  if (o.app !== 'programma-mou-package') return { err: ['Το αρχείο δεν είναι πρόγραμμα από το γραφείο.'] };
  if (o.v !== 1 && o.v !== 2) return { err: ['Μη υποστηριζόμενη έκδοση αρχείου (' + String(o.v).slice(0, 10) + '). Ενημέρωσε την εφαρμογή ή ζήτησε νέο αρχείο από το γραφείο.'] };
  if (!(typeof o.id === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(o.id))) err.push('Λείπει ή δεν είναι έγκυρο το αναγνωριστικό του αρχείου.');
  if (o.issued !== undefined && o.issued !== '' && !validDate(o.issued)) err.push('Μη έγκυρη ημερομηνία έκδοσης.');
  if (o.start !== undefined && o.start !== '' && !validDate(o.start)) err.push('Μη έγκυρη ημερομηνία έναρξης προγράμματος.');
  if (o.client !== undefined && !isStr(o.client, 120)) err.push('Μη έγκυρο όνομα πελάτη.');
  const P = { id: o.id, issued: o.issued || '', start: o.start || '', client: o.client || '', files: {} };

  // αρχεία
  const files = o.files === undefined ? {} : o.files;
  if (!files || typeof files !== 'object' || Array.isArray(files)) err.push('Μη έγκυρα συνημμένα.');
  else Object.entries(files).forEach(([fid, f]) => {
    if (!/^[A-Za-z0-9._-]{1,60}$/.test(fid) || !f || typeof f !== 'object') return err.push('Μη έγκυρο συνημμένο.');
    const m = /^data:([^;,]+);base64,/.exec(typeof f.data === 'string' ? f.data : '');
    if (!m || !PKG.types.includes(m[1])) return err.push('Το συνημμένο «' + String(f.name || fid).slice(0, 40) + '» δεν είναι PDF, Word ή εικόνα.');
    if (f.data.length * 0.75 > PKG.maxFile) return err.push('Το συνημμένο «' + String(f.name || fid).slice(0, 40) + '» είναι πολύ μεγάλο (πάνω από 15 MB).');
    P.files[fid] = { name: isStr(f.name, 200) && f.name ? f.name : 'αρχείο', data: f.data };
  });

  // πρόγραμμα
  if (o.plan !== undefined) {
    const pl = o.plan;
    if (!pl || typeof pl !== 'object' || !Array.isArray(pl.meals) || !Array.isArray(pl.days)) err.push('Μη έγκυρο πρόγραμμα.');
    else {
      if (!pl.meals.length || pl.meals.length > PKG.maxMeals) err.push('Ο αριθμός γευμάτων πρέπει να είναι από 1 έως ' + PKG.maxMeals + '.');
      if (!pl.days.length || pl.days.length > PKG.maxDays) err.push('Ο αριθμός ημερών πρέπει να είναι από 1 έως ' + PKG.maxDays + '.');
      const ids = new Set(), meals = [];
      pl.meals.slice(0, PKG.maxMeals).forEach(m => {
        if (!m || !/^[A-Za-z0-9._-]{1,60}$/.test(m.id) || !isStr(m.name, 80, 1) || ids.has(m.id)) return err.push('Μη έγκυρο ή διπλό γεύμα στο πρόγραμμα.');
        ids.add(m.id); meals.push({ id: m.id, name: m.name.trim() });
      });
      const days = [];
      pl.days.slice(0, PKG.maxDays).forEach((d, i) => {
        if (!d || typeof d !== 'object' || !isStr(d.label, 60) || !d.cells || typeof d.cells !== 'object' || Array.isArray(d.cells)) return err.push('Μη έγκυρη ημέρα (' + (i + 1) + ').');
        const cells = {};
        Object.entries(d.cells).forEach(([mid, t]) => {
          if (!ids.has(mid)) return err.push('Η ημέρα ' + (i + 1) + ' αναφέρεται σε άγνωστο γεύμα.');
          if (typeof t !== 'string') return err.push('Μη έγκυρο κείμενο γεύματος (ημέρα ' + (i + 1) + ').');
          if (t.length > PKG.maxCell) return err.push('Πολύ μεγάλο κείμενο γεύματος (ημέρα ' + (i + 1) + ', όριο ' + PKG.maxCell + ' χαρακτήρες).');
          cells[mid] = t;
        });
        days.push({ label: d.label, cells });
      });
      let instr = '';
      if (pl.instr !== undefined && pl.instr !== null && pl.instr !== '') { if (!isStr(pl.instr, PKG.maxInstr)) err.push('Οι προσωπικές οδηγίες είναι πολύ μεγάλες (όριο ' + PKG.maxInstr + ' χαρακτήρες).'); else instr = pl.instr; }
      P.plan = { meals, days, instr };
      if (o.dietFile !== undefined && o.dietFile !== null) { if (typeof o.dietFile === 'string' && P.files[o.dietFile]) P.dietFile = o.dietFile; else err.push('Το αρχείο διαιτολογίου δεν βρέθηκε στα συνημμένα.'); }
    }
  }
  // μέτρηση σώματος
  if (o.body !== undefined) {
    const b = o.body;
    if (!b || typeof b !== 'object' || !validDate(b.date)) err.push('Μη έγκυρη ημερομηνία μέτρησης σώματος.');
    else {
      const nb = { date: b.date, note: '' };
      Object.entries(LIM).forEach(([k, [lo, hi]]) => {
        const v = b[k]; if (v === null || v === undefined || v === '') return (nb[k] = null);
        if (typeof v !== 'number' || !isFinite(v) || v < lo || v > hi) return err.push('Η τιμή «' + k + '» της μέτρησης είναι εκτός ορίων (' + lo + '–' + hi + ').');
        nb[k] = v;
      });
      if (b.note !== undefined && b.note !== null) { if (!isStr(b.note, 300)) err.push('Η σημείωση μέτρησης είναι πολύ μεγάλη.'); else nb.note = b.note; }
      if (b.fileId !== undefined && b.fileId !== null) { if (typeof b.fileId === 'string' && P.files[b.fileId]) nb.fileId = b.fileId; else err.push('Η ανάλυση σύστασης σώματος δεν βρέθηκε στα συνημμένα.'); }
      if (!['weight', 'fat', 'muscle', 'tbw', 'water', 'visceral'].some(k => nb[k] != null) && !nb.fileId) err.push('Η μέτρηση σώματος δεν περιέχει τιμές.');
      P.body = nb;
    }
  }
  // ραντεβού
  if (o.appt !== undefined) {
    if (!o.appt || typeof o.appt !== 'object' || !validDt(o.appt.dt)) err.push('Μη έγκυρη ημερομηνία/ώρα ραντεβού.');
    else P.appt = { dt: o.appt.dt, note: o.appt.note == null ? '' : (isStr(o.appt.note, 300) ? o.appt.note : (err.push('Η σημείωση ραντεβού είναι πολύ μεγάλη.'), '')) };
  }
  if (!P.plan && !P.body && !P.appt) err.push('Το αρχείο δεν περιέχει πρόγραμμα, μέτρηση ή ραντεβού.');
  return { err, pkg: P };
}

function errorModal(title, list) {
  openModal('<h2>' + esc(title) + '</h2><ul style="padding-left:18px;margin:0 0 10px">' + list.slice(0, 6).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><p class="muted small">Δεν άλλαξε τίποτα στα δεδομένα σου.</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
}
function pkgPreview(P) {
  const rows = [];
  if (P.plan) rows.push(['Διαιτολόγιο', P.plan.days.length + ' ημέρες × ' + P.plan.meals.length + ' γεύματα' + (P.start || P.issued ? ' · έναρξη ' + fmtFull(P.start || P.issued) : '')]);
  if (P.plan && P.plan.instr) rows.push(['Προσωπικές οδηγίες', 'ναι (' + P.plan.instr.length + ' χαρακτήρες)']);
  if (P.body) rows.push(['Μέτρηση σώματος', fmtFull(P.body.date) + (P.body.weight != null ? ' · ' + nf(P.body.weight) + ' kg' : '')]);
  if (P.appt) rows.push(['Επόμενο ραντεβού', fmtLong(P.appt.dt.slice(0, 10)) + ' ' + P.appt.dt.slice(11)]);
  const nf_ = Object.keys(P.files).length; if (nf_) rows.push(['Συνημμένα αρχεία', String(nf_)]);
  return new Promise(res => {
    openModal('<h2>Εισαγωγή από το γραφείο</h2><div class="kv">' + rows.map(r => '<span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b>').join('') + '</div>' +
      '<p class="muted small" style="margin-top:10px">' + (P.plan && S.plans.length ? 'Το νέο διαιτολόγιο προστίθεται· τα προηγούμενα και όλες οι καταγραφές σου διατηρούνται. ' : '') + 'Οι μετρήσεις και τα ραντεβού που υπάρχουν ήδη δεν διαγράφονται.</p><div class="row" style="margin-top:12px"><button class="grow" id="pNo">Άκυρο</button><button class="grow pri" id="pYes">Εισαγωγή</button></div>');
    $('#pNo').onclick = () => { closeModal(); res(false); }; $('#pYes').onclick = () => { closeModal(); res(true); };
  });
}

async function importPkgFile(el) {
  const file = el.files[0]; el.value = ''; if (!file) return;
  if (file.size > PKG.maxBytes) return errorModal('Το αρχείο δεν εισήχθη', ['Το αρχείο είναι πολύ μεγάλο (πάνω από 40 MB).']);
  let o; try { o = JSON.parse(await file.text()); } catch (e) { return errorModal('Το αρχείο δεν εισήχθη', ['Το αρχείο δεν είναι έγκυρο.']); }
  if (o && (o.app === 'programma-mou' || o.app === 'selfmic-backup' || o.app === 'selfmic-backup-enc')) return toast('Αυτό είναι αντίγραφο ασφαλείας. Η επαναφορά γίνεται από την καρτέλα «Ραντεβού».');
  const { err, pkg } = validatePackage(o);
  if (err.length) return errorModal('Το αρχείο δεν εισήχθη', err);
  if (S.pkgs.includes(pkg.id)) return toast('Αυτό το αρχείο έχει ήδη εισαχθεί');
  for (const [, f] of Object.entries(pkg.files)) { // έλεγχος περιεχομένου συνημμένων ΠΡΙΝ την προεπισκόπηση
    const blob = dataUrlToBlob(f.data);
    if (!blob || !await sniffOK(blob)) return errorModal('Το αρχείο δεν εισήχθη', ['Το συνημμένο «' + f.name.slice(0, 40) + '» δεν είναι έγκυρο PDF, Word ή εικόνα.']);
  }
  if (!await pkgPreview(pkg)) return;
  await commitPackage(pkg);
}
/* Ατομική εγγραφή: πρώτα τα αρχεία (και έλεγχος περιεχομένου), μετά η κατάσταση· ό,τι αποτύχει ακυρώνει τα πάντα. */
async function commitPackage(P) {
  const snap = JSON.stringify(S), written = [], fmap = {};
  const abort = async msg => { for (const id of written) await idb.del(id); S = migrate(JSON.parse(snap)); save(); render(true); errorModal('Η εισαγωγή ακυρώθηκε', [msg]); };
  try {
    for (const [fid, f] of Object.entries(P.files)) {
      const blob = dataUrlToBlob(f.data);
      if (!blob || !await sniffOK(blob)) return await abort('Το συνημμένο «' + f.name.slice(0, 40) + '» δεν είναι έγκυρο αρχείο.');
      const nid = uid();
      if (!await idb.put(nid, blob)) { written.push(nid); return await abort('Δεν υπάρχει αρκετός χώρος αποθήκευσης στη συσκευή.'); }
      written.push(nid); fmap[fid] = { id: nid, name: f.name, type: blob.type, size: blob.size };
    }
    if (P.plan) {
      const df = P.dietFile ? fmap[P.dietFile] : null;
      S.plans.push({ id: P.id, issued: P.issued, start: P.start || P.issued || todayKey(), meals: P.plan.meals, days: P.plan.days, instr: P.plan.instr || '' });
      S.plan = planListOf(S.plans).slice(-1)[0];
      if (df) S.files.push({ ...df, kind: 'diet', added: todayKey(), src: 'office', pkg: P.id });
    }
    if (P.body) {
      if (P.body.height) S.settings.height = P.body.height;
      const bf = P.body.fileId ? fmap[P.body.fileId] : null;
      if (bf) S.files.push({ ...bf, kind: 'body', added: todayKey(), src: 'office', pkg: P.id });
      S.body.push({ id: P.id + '-body', date: P.body.date, added: todayKey(), weight: P.body.weight, fat: P.body.fat, muscle: P.body.muscle, tbw: P.body.tbw, height: P.body.height, water: P.body.water, visceral: P.body.visceral, note: P.body.note || '', fileId: bf ? bf.id : null, src: 'office', pkg: P.id });
    }
    if (P.appt) { rememberAppt(P.appt.dt); S.appt = { dt: P.appt.dt, place: '', note: P.appt.note || '' }; }
    if (!S.settings.clientName && P.client) S.settings.clientName = P.client;
    S.pkgs.push(P.id);
    if (!save()) return await abort('Δεν ήταν δυνατή η αποθήκευση στη συσκευή (πιθανώς γεμάτος χώρος).');
  } catch (e) { return await abort('Απρόσμενο σφάλμα· δεν άλλαξε τίποτα.'); }
  askPersist();
  const parts = []; if (P.plan) parts.push('πρόγραμμα'); if (P.body) parts.push('μέτρηση σώματος'); if (P.appt) parts.push('ραντεβού');
  toast('Εισήχθησαν: ' + parts.join(', ')); render();
}
