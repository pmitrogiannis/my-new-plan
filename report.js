'use strict';
/* =====================  Αναφορά «selfMIC Method — Progress Report»  =====================
   Ένα ενιαίο σύνολο δεδομένων (R) → ενιαία «μπλοκ» περιεχομένου → τρεις αποδόσεις:
   προεπισκόπηση HTML, PDF και απλό κείμενο. Έτσι οι αριθμοί συμφωνούν παντού. */

const REPORT_TITLE = APP_NAME + ' — Progress Report';
const PRIVACY_FOOT = 'Περιέχει προσωπικά δεδομένα υγείας — κοινοποιείται μόνο με ενέργεια του πελάτη';
const dShort = k => parseKey(k).toLocaleDateString('el-GR', { weekday: 'short', day: 'numeric', month: 'short' });
const dayName = i => (i + 1) + 'η ημέρα';

function buildReport(from, to, rid) {
  const today = todayKey();
  const start = from < S.firstUse ? S.firstUse : from;
  const end = to > today ? today : to;
  const keys = []; for (let k = start; k <= end; k = addDays(k, 1)) keys.push(k);
  const R = { from, to, start, end, keys, clamped: start !== from || end !== to, client: S.settings.clientName, generated: today, rid: rid || '' };

  R.days = keys.map(k => {
    const l = S.logs[k] || {}, st = dayStats(k);
    const meals = dayMeals(k).map(m => { const e = (l.m || {})[m.id] || {}; return { name: m.name, s: ST[e.s] ? e.s : null, t: e.t || '' }; });
    return { k, pd: dayPd(k), st, meals, workouts: S.workouts.filter(w => w.date === k), rest: !!l.rest, water: l.water || 0, note: l.note || '' };
  });
  R.tot = sumStats(keys);

  // ανά γεύμα
  const bm = {};
  R.days.forEach(d => d.meals.forEach(m => { if (!m.s) return; const o = bm[m.name] = bm[m.name] || { name: m.name, rec: 0, ok: 0, eq: 0, add: 0, diff: 0, none: 0 }; o.rec++; o[m.s]++; }));
  R.byMeal = Object.values(bm).map(o => ({ ...o, changes: o.rec - o.ok })).sort((a, b) => b.changes - a.changes);

  // ανά ημέρα διαιτολογίου
  const N = S.plan ? S.plan.days.length : 7;
  const NN = Math.max(N, ...R.days.map(d => (d.pd != null ? d.pd + 1 : 0)));
  R.planDays = []; for (let i = 0; i < NN; i++) R.planDays.push({ i, times: 0, rec: 0, sum: 0, nPas: 0 });
  R.days.forEach(d => { if (d.pd != null && R.planDays[d.pd]) { const p = R.planDays[d.pd]; p.times++; p.rec += d.st.rec; if (d.st.pas != null) { p.sum += d.st.pas; p.nPas++; } } });
  R.planDays.forEach(p => { p.avg = p.nPas ? p.sum / p.nPas : null; }); // μέσος όρος των διαθέσιμων ημερήσιων σκορ

  // εβδομάδες Δευτέρα–Κυριακή που τέμνουν την περίοδο
  const wsSet = []; keys.forEach(k => { const w = weekStart(k); if (!wsSet.includes(w)) wsSet.push(w); });
  R.weeks = wsSet.map(ws => {
    const days = [], used = [];
    for (let i = 0; i < 7; i++) {
      const k = addDays(ws, i), inR = k >= start && k <= end, future = k > today, s = dayStats(k);
      days.push({ k, inR, future, st: s });
      if (inR) used.push(k);
    }
    return { ws, we: addDays(ws, 6), days, ...sumStats(used) };
  });

  // ενυδάτωση, άσκηση, σώμα, σημειώσεις
  R.hyd = hydStats(keys);
  R.ex = exStats(keys);
  R.recDays = keys.filter(k => dayStats(k).rec > 0).length;
  R.cmp = compareFor(start, end);
  R.nextNote = S.nextNote && String(S.nextNote.text || '').trim() ? S.nextNote : null;
  R.body = [...S.body].filter(b => b.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  R.notes = R.days.filter(d => d.note).map(d => ({ k: d.k, t: d.note }));
  return R;
}

function reportBlocks(R) {
  const B = [];
  const bodyRow = b => { const m = bodyMetrics(b); return [fmtFull(b.date), nf(m.weight), nf(m.fm), nf(m.fat), nf(m.muscle), nf(m.bmi), nf(m.tbw)]; };
  B.push({ t: 'title', text: REPORT_TITLE });
  B.push({ t: 'meta', rows: [
    R.client ? ['Όνομα', R.client] : null,
    ['Περίοδος αξιολόγησης', fmtFull(R.start) + ' – ' + fmtFull(R.end)],
    ['Ημερομηνία δημιουργίας', fmtFull(R.generated)],
    R.rid ? ['Κωδικός αναφοράς', R.rid] : null
  ].filter(Boolean) });
  if (R.clamped) B.push({ t: 'note', text: 'Η περίοδος που ζητήθηκε (' + fmtFull(R.from) + ' – ' + fmtFull(R.to) + ') περιορίστηκε στις ημέρες χρήσης της εφαρμογής μέχρι σήμερα.' });
  if (!R.keys.length) { B.push({ t: 'p', text: 'Δεν υπάρχουν ημέρες αξιολόγησης σε αυτή την περίοδο.' }); return B; }

  B.push({ t: 'h2', text: 'Συνοπτική εικόνα' });
  const T = R.tot;
  B.push({ t: 'kv', rows: [
    ['Σκορ εφαρμογής διαιτολογίου (PAS)', T.pas == null ? 'Χωρίς καταγραφή' : nf(T.pas) + '%'],
    ['Πληρότητα καταγραφής (RC)', T.planned == null ? 'Μη διαθέσιμο' : T.rec + '/' + T.planned + ' γεύματα (' + nf(T.rc) + '%)'],
    ['Ημέρες στην περίοδο', String(R.keys.length)],
    ['Ημέρες με καταγραφή γευμάτων', R.recDays + ' από ' + R.keys.length],
    ['Ημέρες με καταγραφή ενυδάτωσης', R.hyd.n + ' από ' + R.keys.length],
    ['Ημέρες με καταγραφή άσκησης (ή δήλωση χωρίς άσκηση)', R.ex.covered + ' από ' + R.keys.length]
  ] });
  B.push({ t: 'note', text: SCORE_NOTE + ' Το PAS υπολογίζεται μόνο από τα γεύματα που καταγράφηκαν· το RC δείχνει πόσα από τα προγραμματισμένα γεύματα καταγράφηκαν. Δεν περιλαμβάνονται άσκηση και ενυδάτωση. Όλα τα στοιχεία είναι αυτοαναφερόμενα από τον πελάτη. Οι ημέρες χωρίς καταγραφή δεν θεωρούνται μηδενικές τιμές.' });

  B.push({ t: 'h3', text: 'Σύνοψη επιλογών γευμάτων' });
  const rows = ST_ORDER.map(s => [ST[s].full, String(T.counts[s]), ST[s].pts + '%']);
  rows.push(['Χωρίς καταγραφή', T.planned == null ? '–' : String(T.planned - T.rec), '–']);
  B.push({ t: 'table', head: ['Επιλογή', 'Γεύματα', 'Βαθμός'], rows, align: ['l', 'r', 'r'], widths: [112, 34, 34] });

  B.push({ t: 'h3', text: 'Γεύματα με συχνότερες αλλαγές ή παραλείψεις' });
  const ch = R.byMeal.filter(m => m.changes > 0).slice(0, 5);
  if (!ch.length) B.push({ t: 'p', text: R.byMeal.length ? 'Δεν υπάρχουν αλλαγές ή παραλείψεις στα γεύματα που καταγράφηκαν.' : 'Δεν υπάρχουν δεδομένα.' });
  else B.push({ t: 'table', head: ['Γεύμα', 'Καταγρ.', 'Ισοδύν.', '+ Επιπλ.', 'Άλλη', 'Δεν έφαγα'], rows: ch.map(m => [m.name, m.rec, m.eq, m.add, m.diff, m.none].map(String)), align: ['l', 'r', 'r', 'r', 'r', 'r'], widths: [60, 24, 24, 24, 24, 24] });

  B.push({ t: 'h3', text: 'Ημέρες διαιτολογίου που επιλέχθηκαν' });
  B.push({ t: 'table', head: ['Ημέρα', 'Φορές', 'Σκορ (PAS)'], rows: R.planDays.map(p => [dayName(p.i), p.times ? p.times + (p.times === 1 ? ' φορά' : ' φορές') : '0 φορές', p.avg == null ? '–' : nf(p.avg) + '%']), align: ['l', 'r', 'r'], widths: [60, 60, 60] });
  B.push({ t: 'note', text: 'Σκορ ημέρας διαιτολογίου = μέσος όρος των διαθέσιμων ημερήσιων σκορ των ημερών που επιλέχθηκε.' });

  B.push({ t: 'h2', text: 'Σύγκριση με την προηγούμενη περίοδο' });
  const crow = compareRows(R.cmp);
  if (!crow) B.push({ t: 'p', text: 'Μη διαθέσιμο: δεν υπάρχει προηγούμενη ολοκληρωμένη περίοδος που να τελειώνει ακριβώς πριν την έναρξη αυτής της αναφοράς (η σύγκριση γίνεται μεταξύ διαδοχικών ραντεβού).' });
  else { B.push({ t: 'table', head: ['', 'Προηγούμενη', 'Τρέχουσα', 'Μεταβολή'], rows: crow, align: ['l', 'l', 'l', 'l'], widths: [44, 44, 44, 44] }); B.push({ t: 'note', text: COMPARE_NOTE }); }

  B.push({ t: 'h2', text: 'Ενυδάτωση' });
  B.push({ t: 'p', text: R.hyd.n ? 'Μέση ημερήσια καταγεγραμμένη ποσότητα: ' + fmtVol(R.hyd.avg) + ' · μέγιστη ' + fmtVol(R.hyd.max) + ' · ελάχιστη ' + fmtVol(R.hyd.min) + ' · σε ' + R.hyd.n + ' ' + (R.hyd.n === 1 ? 'ημέρα' : 'ημέρες') + ' με στοιχεία από ' + R.keys.length + '. Οι ημέρες χωρίς καταγραφή δεν υπολογίζονται ως μηδέν.' : 'Δεν υπάρχουν δεδομένα ενυδάτωσης στην περίοδο.' });

  B.push({ t: 'h2', text: 'Άσκηση' });
  if (!R.ex.covered) B.push({ t: 'p', text: 'Δεν υπάρχουν δεδομένα άσκησης στην περίοδο.' });
  else {
    B.push({ t: 'kv', rows: [['Ημέρες με άσκηση', R.ex.exDays + ' από ' + R.keys.length], ['Συνεδρίες', String(R.ex.sessions)], ['Συνολική διάρκεια', R.ex.minutes + ' λεπτά'], ['Μέση διάρκεια συνεδρίας', R.ex.avgMin == null ? '–' : nf(R.ex.avgMin, 0) + ' λεπτά'], ['Αναγωγή ανά 7 ημέρες περιόδου', nf(R.ex.perWeek, 0) + ' λεπτά · ' + nf(R.ex.sessPerWeek, 1) + ' συνεδρίες'], ['Ημέρες που δήλωσα ότι δεν έκανα άσκηση', String(R.ex.rest)]] });
    B.push({ t: 'note', text: 'Μια ημέρα χωρίς καταγραφή δεν σημαίνει αδράνεια· η αναγωγή αφορά μόνο όσα καταγράφηκαν.' });
    if (R.ex.byType.length) B.push({ t: 'table', head: ['Είδος', 'Συνεδρίες', 'Λεπτά'], rows: R.ex.byType.map(o => [o.type, String(o.n), String(o.min)]), align: ['l', 'r', 'r'], widths: [100, 40, 40] });
  }

  B.push({ t: 'h2', text: 'Σύσταση σώματος (μετρήσεις γραφείου)' });
  if (!R.body.length) B.push({ t: 'p', text: 'Δεν υπάρχουν καταχωρημένες μετρήσεις.' });
  else {
    const last = R.body[R.body.length - 1], prev = R.body[R.body.length - 2];
    const dl = (k, u) => (last[k] != null && prev && prev[k] != null) ? ' (' + (last[k] - prev[k] > 0 ? '+' : '') + nf(last[k] - prev[k]) + ' ' + u + ' από ' + fmtShort(prev.date) + ')' : '';
    const kv = [['Τελευταία μέτρηση', fmtFull(last.date)]];
    const lm = bodyMetrics(last), pm = prev ? bodyMetrics(prev) : null;
    BM.forEach(([k, lb, u]) => { if (lm[k] == null) return; kv.push([lb, nf(lm[k]) + ' ' + u + (pm && pm[k] != null && (k === 'weight' || k === 'fm') ? ' (' + bmDelta(lm[k] - pm[k], u) + ' από ' + fmtShort(prev.date) + ')' : '')]); });
    if (last.visceral != null) kv.push(['Σπλαχνικό λίπος', nf(last.visceral)]);
    B.push({ t: 'kv', rows: kv });
  }

  if (R.nextNote) { B.push({ t: 'h2', text: 'Τι θέλω να συζητήσω με τον διαιτολόγο μου' }); B.push({ t: 'p', text: R.nextNote.text }); }
  B.push({ t: 'h2', text: 'Σημειώσεις πελάτη' });
  if (!R.notes.length) B.push({ t: 'p', text: 'Δεν υπάρχουν σημειώσεις ημέρας στην περίοδο.' });
  else B.push({ t: 'list', items: R.notes.map(n => dShort(n.k) + ': ' + n.t) });

  B.push({ t: 'pagebreak' });
  B.push({ t: 'h2', text: 'Αναλυτικά ανά ημερομηνία' });
  R.days.forEach(d => {
    const has = d.meals.some(m => m.s || m.t) || d.workouts.length || d.rest || d.water || d.note || d.pd != null;
    B.push({ t: 'h3', keep: 62, text: dShort(d.k) + ' ' + parseKey(d.k).getFullYear() + ' · ' + (d.pd != null ? dayName(d.pd) + ' διαιτολογίου' : 'δεν επιλέχθηκε ημέρα διαιτολογίου') });
    if (!has) { B.push({ t: 'p', text: 'Χωρίς καταγραφή.' }); return; }
    B.push({ t: 'p', text: 'Σκορ εφαρμογής διαιτολογίου: ' + (d.st.pas == null ? 'Χωρίς καταγραφή' : nf(d.st.pas) + '%') + ' · Πληρότητα: ' + (d.st.planned == null ? 'Μη διαθέσιμο' : d.st.rec + '/' + d.st.planned) });
    const mr = d.meals.map(m => [m.name, m.s ? ST[m.s].short : 'Χωρίς καταγραφή', m.t || '']);
    B.push({ t: 'table', head: ['Γεύμα', 'Επιλογή', 'Σχόλιο'], rows: mr, align: ['l', 'l', 'l'], widths: [44, 44, 92] });
    const bits = [];
    bits.push('Άσκηση: ' + (d.workouts.length ? d.workouts.map(w => w.type + ' ' + w.min + '΄').join(' + ') : (d.rest ? 'δήλωσε ότι δεν έκανε' : 'χωρίς καταγραφή')));
    bits.push('Ενυδάτωση: ' + (d.water ? nf(d.water, 0) + ' ml' : 'χωρίς καταγραφή'));
    if (d.note) bits.push('Σημείωση: ' + d.note);
    B.push({ t: 'p', text: bits.join(' · ') });
  });

  B.push({ t: 'h2', text: 'Αναλυτικά ανά εβδομάδα (Δευτέρα–Κυριακή)' });
  R.weeks.forEach(w => {
    B.push({ t: 'h3', keep: 62, text: 'Εβδομάδα ' + fmtShort(w.ws) + ' – ' + fmtShort(w.we) + ' · PAS ' + (w.pas == null ? 'Χωρίς καταγραφή' : nf(w.pas) + '%') + ' · RC ' + (w.planned == null ? 'Μη διαθέσιμο' : w.rec + '/' + w.planned + ' (' + nf(w.rc) + '%)') });
    B.push({ t: 'table', head: ['Ημέρα', 'PAS', 'RC', 'Κατάσταση'], align: ['l', 'r', 'r', 'l'], widths: [50, 30, 30, 70],
      rows: w.days.map(d => {
        if (d.future) return [dShort(d.k), '–', '–', 'Μελλοντική ημέρα'];
        if (!d.inR) return [dShort(d.k), '–', '–', 'Εκτός περιόδου αναφοράς'];
        if (d.st.rec === 0) return [dShort(d.k), '–', d.st.planned == null ? '–' : '0/' + d.st.planned, 'Χωρίς καταγραφή'];
        return [dShort(d.k), nf(d.st.pas) + '%', d.st.rec + '/' + d.st.planned, 'Καταγράφηκε'];
      }) });
  });

  B.push({ t: 'h2', text: 'Αναλυτικά ανά ημέρα διαιτολογίου' });
  B.push({ t: 'table', head: ['Ημέρα', 'Φορές', 'Γεύματα καταγρ.', 'PAS'], align: ['l', 'r', 'r', 'r'], widths: [50, 40, 50, 40],
    rows: R.planDays.map(p => [dayName(p.i), String(p.times), String(p.rec), p.avg == null ? '–' : nf(p.avg) + '%']) });

  B.push({ t: 'h2', text: 'Ιστορικό μετρήσεων σώματος' });
  if (!R.body.length) B.push({ t: 'p', text: 'Δεν υπάρχουν καταχωρημένες μετρήσεις.' });
  else B.push({ t: 'table', head: ['Ημερομηνία', 'Βάρος kg', 'Λιπ. μάζα kg', 'Λίπος %', 'Μυϊκή kg', 'BMI', 'TBW kg'], align: ['l', 'r', 'r', 'r', 'r', 'r', 'r'], widths: [40, 22, 24, 20, 22, 20, 22], rows: R.body.map(bodyRow) });

  const rec = [];
  if (OFFICE.email) rec.push('Email: ' + OFFICE.email);
  if (OFFICE.viber) rec.push('Viber: ' + OFFICE.viber);
  if (rec.length) B.push({ t: 'note', text: 'Προτεινόμενοι παραλήπτες — ' + rec.join(' · ') });
  return B;
}

/* ---------- προεπισκόπηση HTML ---------- */
function blocksHTML(B) {
  let h = '<div class="rp"><div class="rh"><img src="icon-192.png" alt="" width="44" height="44"><div>';
  B.forEach((b, i) => {
    if (b.t === 'title') h += '<h1>' + esc(b.text) + '</h1></div></div>';
    else if (b.t === 'meta') h += b.rows.map(r => '<p style="margin:0"><b>' + esc(r[0]) + ':</b> ' + esc(r[1]) + '</p>').join('');
    else if (b.t === 'h2') h += '<h2>' + esc(b.text) + '</h2>';
    else if (b.t === 'h3') h += '<h3>' + esc(b.text) + '</h3>';
    else if (b.t === 'p') h += '<p>' + esc(b.text) + '</p>';
    else if (b.t === 'note') h += '<p class="muted small">' + esc(b.text) + '</p>';
    else if (b.t === 'kv') h += '<table><tbody>' + b.rows.map(r => '<tr><th style="width:55%">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table>';
    else if (b.t === 'list') h += '<ul style="margin:0 0 8px;padding-left:18px;font-size:.85rem">' + b.items.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    else if (b.t === 'table') h += '<table><thead><tr>' + b.head.map((x, j) => '<th class="' + (b.align[j] === 'r' ? 'r' : '') + '">' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' + b.rows.map(r => '<tr>' + r.map((c, j) => '<td class="' + (b.align[j] === 'r' ? 'r' : '') + '">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  });
  return h + '<p class="foot">' + esc(PRIVACY_FOOT) + '</p></div>';
}
/* ---------- απλό κείμενο (αντιγραφή) ---------- */
function blocksText(B) {
  const L = [];
  B.forEach(b => {
    if (b.t === 'title') L.push(b.text.toUpperCase(), '');
    else if (b.t === 'meta') { b.rows.forEach(r => L.push(r[0] + ': ' + r[1])); L.push(''); }
    else if (b.t === 'h2') L.push('', '— ' + b.text.toUpperCase() + ' —');
    else if (b.t === 'h3') L.push('', b.text);
    else if (b.t === 'p' || b.t === 'note') L.push(b.text);
    else if (b.t === 'kv') b.rows.forEach(r => L.push('  ' + r[0] + ': ' + r[1]));
    else if (b.t === 'list') b.items.forEach(x => L.push('  • ' + x));
    else if (b.t === 'table') { L.push('  ' + b.head.join(' | ')); b.rows.forEach(r => L.push('  ' + r.join(' | '))); }
  });
  L.push('', PRIVACY_FOOT);
  return L.join('\n');
}

/* ---------- PDF (jsPDF από το repo + γραμματοσειρά DejaVu Sans με ελληνικά) ---------- */
let _pdfLib = null; const _assets = {};
function loadPdfLib() {
  if (window.jspdf) return Promise.resolve();
  if (_pdfLib) return _pdfLib;
  _pdfLib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = res; s.onerror = () => { _pdfLib = null; rej(new Error('Δεν φορτώθηκε η βιβλιοθήκη PDF')); }; document.head.appendChild(s); });
  return _pdfLib;
}
async function assetB64(url) {
  if (_assets[url]) return _assets[url];
  const r = await fetch(url); if (!r.ok) throw new Error('Λείπει το αρχείο ' + url);
  const bytes = new Uint8Array(await r.arrayBuffer()); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return (_assets[url] = btoa(bin));
}
async function blocksPDF(B) {
  await loadPdfLib();
  const [reg, bold, logo] = await Promise.all([assetB64('fonts/DejaVuSans.ttf'), assetB64('fonts/DejaVuSans-Bold.ttf'), assetB64('icon-192.png')]);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('DejaVuSans.ttf', reg); doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', bold); doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  doc.setProperties({ title: REPORT_TITLE, subject: 'Αναφορά αυτοπαρακολούθησης', creator: APP_NAME });
  const PW = 210, PH = 297, M = 15, CW = PW - 2 * M, BOTTOM = PH - 20, PT = 0.3528;
  let y = M;
  const font = (b, s) => { doc.setFont('DejaVu', b ? 'bold' : 'normal'); doc.setFontSize(s); };
  const lh = s => s * PT * 1.38;
  const ensure = h => { if (y + h > BOTTOM) { doc.addPage(); y = M; return true; } return false; };
  function para(str, o = {}) {
    const size = o.size || 9.5, bd = !!o.bold, col = o.color || [30, 43, 40], x = o.x == null ? M : o.x, w = o.w || CW;
    font(bd, size); doc.setTextColor(col[0], col[1], col[2]);
    const lines = doc.splitTextToSize(String(str), w);
    lines.forEach(ln => { ensure(lh(size)); doc.text(ln, x, y + size * PT); y += lh(size); });
    y += o.gap == null ? 1.2 : o.gap;
  }
  function table(b) {
    const size = 8.3, padX = 1.6, padY = 1.0, ws = b.widths, total = ws.reduce((a, c) => a + c, 0);
    const scale = total > CW ? CW / total : 1, W = ws.map(w => w * scale);
    const draw = (cells, head) => {
      font(head, size);
      const wr = cells.map((c, i) => doc.splitTextToSize(String(c == null ? '' : c), W[i] - 2 * padX));
      const h = Math.max(...wr.map(a => a.length)) * lh(size) + 2 * padY;
      if (ensure(h) && !head) { draw(b.head, true); }
      let x = M;
      if (head) { doc.setFillColor(236, 240, 236); doc.rect(M, y, W.reduce((a, c) => a + c, 0), h, 'F'); }
      doc.setDrawColor(205, 212, 205); doc.setLineWidth(0.15);
      cells.forEach((c, i) => {
        doc.rect(x, y, W[i], h); font(head, size); doc.setTextColor(30, 43, 40);
        wr[i].forEach((ln, j) => doc.text(ln, b.align[i] === 'r' ? x + W[i] - padX : x + padX, y + padY + size * PT + j * lh(size), { align: b.align[i] === 'r' ? 'right' : 'left' }));
        x += W[i];
      });
      y += h;
    };
    ensure(lh(size) * 3 + 2 * padY); draw(b.head, true); b.rows.forEach(r => draw(r, false)); y += 2.5;
  }
  for (const b of B) {
    if (b.t === 'title') {
      doc.addImage('data:image/png;base64,' + logo, 'PNG', M, y, 16, 16);
      font(true, 15); doc.setTextColor(30, 43, 40); doc.text(b.text, M + 20, y + 7.5);
      if (OFFICE.name) { font(false, 8.5); doc.setTextColor(104, 119, 111); doc.text(OFFICE.name, M + 20, y + 13); }
      y += 21;
    } else if (b.t === 'meta') { b.rows.forEach(r => { para(r[0] + ': ' + r[1], { size: 9.5, gap: 0.6 }); }); y += 1.5; }
    else if (b.t === 'h2') { ensure(18); y += 3; para(b.text, { size: 12, bold: true, color: [47, 125, 109], gap: 0.4 }); doc.setDrawColor(47, 125, 109); doc.setLineWidth(0.4); doc.line(M, y, M + CW, y); y += 2.5; }
    else if (b.t === 'h3') { ensure(b.keep || 14); y += 1.5; para(b.text, { size: 10, bold: true, gap: 0.8 }); }
    else if (b.t === 'p') para(b.text, { size: 9.3 });
    else if (b.t === 'note') para(b.text, { size: 7.8, color: [104, 119, 111], gap: 1.8 });
    else if (b.t === 'kv') {
      b.rows.forEach(r => {
        const lw = 78; font(true, 9.3); const ll = doc.splitTextToSize(r[0], lw - 3); font(false, 9.3); const vl = doc.splitTextToSize(r[1], CW - lw);
        const n = Math.max(ll.length, vl.length, 1); ensure(lh(9.3) * n);
        doc.setTextColor(30, 43, 40); font(true, 9.3); ll.forEach((ln, j) => doc.text(ln, M, y + 9.3 * PT + j * lh(9.3)));
        font(false, 9.3); vl.forEach((ln, j) => doc.text(ln, M + lw, y + 9.3 * PT + j * lh(9.3)));
        y += lh(9.3) * n + 0.6;
      });
      y += 1.5;
    }
    else if (b.t === 'list') b.items.forEach(x => para('• ' + x, { size: 9, x: M + 2, w: CW - 2, gap: 0.5 }));
    else if (b.t === 'table') table(b);
    else if (b.t === 'pagebreak') { doc.addPage(); y = M; }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); font(false, 7.5); doc.setTextColor(104, 119, 111);
    doc.setDrawColor(205, 212, 205); doc.setLineWidth(0.2); doc.line(M, PH - 14, PW - M, PH - 14);
    doc.text(PRIVACY_FOOT, M, PH - 9.5); doc.text('Σελίδα ' + i + '/' + n, PW - M, PH - 9.5, { align: 'right' });
  }
  return doc.output('blob');
}
const reportFileName = (R, ext) => 'selfMIC_Report_' + R.start + '_' + R.end + '.' + (ext || 'pdf');

/* ---------- ροή: προεπισκόπηση, αποθήκευση, κοινοποίηση ---------- */
let CUR = null;
function openReport() {
  const from = ui.repFrom || prevApptKey(), to = ui.repTo || todayKey();
  if (!from) { ui.tab = 'appt'; render(); toast('Διάλεξε ημερομηνία έναρξης για την αναφορά.'); return; }
  if (from > to) return toast('Η ημερομηνία έναρξης είναι μετά τη λήξη.');
  const token = uid(), rid = token.replace(/-/g, '').slice(0, 8).toUpperCase();
  const R = buildReport(from, to, rid), B = reportBlocks(R);
  CUR = { token, rid, R, B, text: blocksText(B), pdf: null, histId: null };
  const lb = S.settings.lastBackup, bdays = lb ? Math.round((parseKey(todayKey()) - parseKey(lb)) / 86400000) : null;
  const bkHint = (!lb || bdays > 30) ? '<p class="small" style="margin:8px 0 0">💾 ' + (lb ? 'Το τελευταίο αντίγραφο ασφαλείας ήταν πριν από ' + bdays + ' ημέρες.' : 'Δεν έχεις κάνει ακόμη αντίγραφο ασφαλείας.') + ' Το PDF δεν το αντικαθιστά· κάνε αντίγραφο από την καρτέλα «Ραντεβού».</p>' : '';
  const subject = encodeURIComponent(REPORT_TITLE + ' ' + R.start + ' – ' + R.end);
  const mailBody = encodeURIComponent('Επισύναψε το PDF που μόλις αποθήκευσες.');
  openModal('<div class="mbody"><div class="banner info" style="margin-bottom:10px">Προεπισκόπηση. Δεν έχει σταλεί τίποτα. Εσύ αποφασίζεις αν και πώς θα κοινοποιηθεί.</div>' + blocksHTML(B) +
    '<div class="card" style="margin-top:14px"><h2>Πώς να τη στείλεις</h2><ol style="margin:0;padding-left:18px;font-size:.9rem"><li>Πάτα <b>Αποθήκευση PDF</b> ή <b>Αποθήκευση Word</b>, ώστε να μείνει ως αρχείο στη συσκευή σου (στα Αρχεία ή στις Λήψεις).</li><li>Πάτα <b>Κοινοποίηση</b> (PDF ή Word) και διάλεξε Gmail/Mail ή Viber και τον παραλήπτη.</li></ol>' +
    '<p class="muted small" style="margin:8px 0 0">Αν η συσκευή σου δεν υποστηρίζει κοινοποίηση αρχείου: αποθήκευσε το PDF και επισύναψέ το χειροκίνητα σε email ή μήνυμα Viber.</p>' +
    bkHint + (OFFICE.email || OFFICE.viber ? '<p class="small" style="margin:8px 0 0"><b>Προτεινόμενοι παραλήπτες:</b><br>' + (OFFICE.email ? 'Email: ' + esc(OFFICE.email) + '<br>' : '') + (OFFICE.viber ? 'Viber: ' + esc(OFFICE.viber) : '') + '</p>' : '') +
    (OFFICE.email ? '<p style="margin:8px 0 0"><a class="btn full" href="mailto:' + esc(OFFICE.email) + '?subject=' + subject + '&body=' + mailBody + '">Άνοιγμα email (το PDF το επισυνάπτεις εσύ)</a></p><p class="muted small" style="margin:4px 0 0">Το email δεν επισυνάπτει αρχείο αυτόματα.</p>' : '') + '</div></div>' +
    '<div class="mbar"><button class="pri" id="rp-save" data-act="rp-save" disabled>Αποθήκευση PDF</button><button class="pri" id="rp-share" data-act="rp-share" disabled>Κοινοποίηση PDF</button><button id="rp-word" data-act="rp-word">Αποθήκευση Word</button><button id="rp-wshare" data-act="rp-wshare">Κοινοποίηση Word</button><button data-act="rp-copy">Αντιγραφή κειμένου</button><button data-act="close-modal">Κλείσιμο</button><div class="small muted full2" id="rp-status">Προετοιμασία PDF…</div></div>', true);
  blocksPDF(B).then(blob => {
    if (!CUR || CUR.token !== token) return;
    CUR.pdf = blob;
    const a = $('#rp-save'), b = $('#rp-share'), s = $('#rp-status');
    if (a) a.disabled = false; if (b) b.disabled = false;
    if (s) s.textContent = reportFileName(R) + ' · ' + Math.round(blob.size / 1024) + ' KB';
  }).catch(e => { const s = $('#rp-status'); if (s) s.textContent = 'Δεν ήταν δυνατή η δημιουργία PDF (' + (e && e.message ? e.message : 'σφάλμα') + '). Μπορείς να αντιγράψεις το κείμενο της αναφοράς.'; });
}
A['rp-copy'] = () => { if (CUR) copyText(CUR.text); };
async function addToHistory() { // η αναφορά γίνεται «ολοκληρωμένη» μόνο όταν ο πελάτης την αποθηκεύσει ή την κοινοποιήσει· μένει αμετάβλητη
  if (!CUR || !CUR.pdf || CUR.histId) return;
  const id = 'rep-' + uid();
  if (!await idb.put(id, CUR.pdf)) { await idb.del(id); toast('Η αναφορά δεν αποθηκεύτηκε στο ιστορικό της εφαρμογής (δεν υπάρχει αρκετός χώρος ή δεν επιτρέπεται). Το PDF μπορεί παρ’ όλα αυτά να αποθηκευτεί ως αρχείο.'); return; }
  S.reports.push({ id, rid: CUR.rid, created: new Date().toISOString(), start: CUR.R.start, end: CUR.R.end, size: CUR.pdf.size });
  if (!save()) { S.reports.pop(); await idb.del(id); toast('Δεν ήταν δυνατή η αποθήκευση στο ιστορικό.'); return; }
  CUR.histId = id;
}
A['rp-save'] = async () => {
  if (!CUR || !CUR.pdf) return;
  download(reportFileName(CUR.R), CUR.pdf, 'application/pdf');
  toast('Ξεκίνησε η αποθήκευση του PDF. Έλεγξε τα Αρχεία ή τις Λήψεις της συσκευής σου.');
  await addToHistory();
};
A['rp-share'] = async () => {
  if (!CUR || !CUR.pdf) return;
  if (await shareBlob(CUR.pdf, reportFileName(CUR.R), REPORT_TITLE + ' ' + CUR.R.start + ' – ' + CUR.R.end)) await addToHistory();
};
const reportDocx = () => { if (!CUR.docx) CUR.docx = blocksDOCX(CUR.B); return CUR.docx; };
A['rp-word'] = async () => {
  if (!CUR) return;
  let blob; try { blob = reportDocx(); } catch (e) { return toast('Δεν ήταν δυνατή η δημιουργία αρχείου Word.'); }
  download(reportFileName(CUR.R, 'docx'), blob, DOC_MIME.docx);
  toast('Ξεκίνησε η αποθήκευση του αρχείου Word. Έλεγξε τα Αρχεία ή τις Λήψεις της συσκευής σου.');
  await addToHistory();
};
A['rp-wshare'] = async () => {
  if (!CUR) return;
  let blob; try { blob = reportDocx(); } catch (e) { return toast('Δεν ήταν δυνατή η δημιουργία αρχείου Word.'); }
  if (await shareBlob(blob, reportFileName(CUR.R, 'docx'), REPORT_TITLE + ' ' + CUR.R.start + ' – ' + CUR.R.end)) await addToHistory();
};
