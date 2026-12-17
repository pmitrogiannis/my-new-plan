'use strict';
/* =====================  Στατιστικά, ημερολόγιο συνολικής εικόνας, σύγκριση περιόδων  =====================
   Όλα βασίζονται στις ίδιες συναρτήσεις βαθμολόγησης της app.js (dayStats/sumStats), ώστε οι αριθμοί να συμφωνούν
   με την οθόνη «Σήμερα» και με το PDF. Η απουσία καταγραφής δεν αντιμετωπίζεται ποτέ ως μηδέν. */

const fmtVol = ml => ml == null ? '–' : nf(ml, 0) + ' ml (' + nf(ml / 1000, 2) + ' L)';
const rangeKeys = (a, b) => { const out = []; for (let k = a; k <= b; k = addDays(k, 1)) out.push(k); return out; };

/* ---------- στατιστικά περιόδου ---------- */
function hydStats(keys) {
  const vals = keys.map(k => (S.logs[k] || {}).water || 0).filter(v => v > 0);
  return { days: keys.length, n: vals.length, avg: vals.length ? vals.reduce((a, c) => a + c, 0) / vals.length : null,
    max: vals.length ? Math.max(...vals) : null, min: vals.length ? Math.min(...vals) : null };
}
function exStats(keys) {
  const set = new Set(keys), wos = S.workouts.filter(w => set.has(w.date));
  const exDays = new Set(wos.map(w => w.date)), restDays = keys.filter(k => (S.logs[k] || {}).rest && !exDays.has(k));
  const byType = {}; wos.forEach(w => { const o = byType[w.type] = byType[w.type] || { type: w.type, n: 0, min: 0 }; o.n++; o.min += w.min || 0; });
  const minutes = wos.reduce((a, w) => a + (w.min || 0), 0), n = keys.length;
  return { days: n, sessions: wos.length, exDays: exDays.size, rest: restDays.length, covered: exDays.size + restDays.length, minutes,
    perWeek: n ? minutes / n * 7 : null, sessPerWeek: n ? wos.length / n * 7 : null, avgMin: wos.length ? minutes / wos.length : null,
    byType: Object.values(byType).sort((a, b) => b.min - a.min) };
}
function bodyInPeriod(a, b) { // η πιο πρόσφατη μέτρηση γραφείου μέσα στην περίοδο
  const r = S.body.filter(x => x.date >= a && x.date <= b).sort((x, y) => x.date.localeCompare(y.date));
  return r.length ? r[r.length - 1] : null;
}
function periodStats(start, end) {
  const today = todayKey(), a = start < S.firstUse ? S.firstUse : start, b = end > today ? today : end;
  const keys = a <= b ? rangeKeys(a, b) : [];
  const t = sumStats(keys);
  return { start: a, end: b, keys, days: keys.length, tot: t, recDays: keys.filter(k => dayStats(k).rec > 0).length,
    hyd: hydStats(keys), ex: exStats(keys), body: bodyInPeriod(a, b) };
}

/* ---------- περίοδοι μεταξύ συνεδριών ----------
   Μη επικαλυπτόμενες περίοδοι με κοινά όρια τις ημερομηνίες των ραντεβού: [ραντεβού i, ραντεβού i+1 − 1 ημέρα].
   Η ημερομηνία του ραντεβού ανήκει στη νέα περίοδο. Η τρέχουσα περίοδος φτάνει έως σήμερα. */
function sessionDates() {
  const t = todayKey(), c = (S.apptPast || []).slice(), ai = apptInfo(); if (ai && ai.days < 0) c.push(ai.key);
  return [...new Set(c.filter(k => k <= t))].sort();
}
function periodsList() {
  const edges = sessionDates(), fu = S.firstUse, t = todayKey();
  if (!edges.length || edges[0] > fu) edges.unshift(fu);
  const out = [];
  edges.forEach((e, i) => { const start = e < fu ? fu : e, end = edges[i + 1] ? addDays(edges[i + 1], -1) : t; if (start <= end) out.push({ start, end }); });
  return out;
}
function compareFor(start, end) {
  const cur = periodStats(start, end), pl = periodsList();
  const pp = pl.find(p => p.end === addDays(start, -1));
  return { cur, prev: pp ? periodStats(pp.start, pp.end) : null };
}
const NA = 'Μη διαθέσιμο';
const dPP = (a, b) => (a == null || b == null) ? NA : ((b - a >= 0 ? '+' : '') + nf(b - a) + ' π.μ.');
function compareRows(cmp) {
  const { prev, cur } = cmp;
  if (!prev) return null;
  const per = p => fmtShort(p.start) + ' – ' + fmtShort(p.end) + ' (' + p.days + ' ημ.)';
  const pasTxt = p => p.tot.pas == null ? 'Χωρίς καταγραφή' : nf(p.tot.pas) + '% (' + p.tot.rec + ' γεύμ.)';
  const rcTxt = p => p.tot.planned == null ? NA : p.tot.rec + '/' + p.tot.planned + ' (' + nf(p.tot.rc) + '%)';
  const hyTxt = p => p.hyd.n ? nf(p.hyd.avg, 0) + ' ml · ' + p.hyd.n + '/' + p.days + ' ημ.' : 'Χωρίς καταγραφή';
  const exTxt = p => p.ex.covered ? nf(p.ex.perWeek, 0) + ' λεπτά/εβδ. · κάλυψη ' + p.ex.covered + '/' + p.days + ' ημ.' : 'Χωρίς καταγραφή';
  const rows = [
    ['Περίοδος', per(prev), per(cur), '–'],
    ['Σκορ εφαρμογής διαιτολογίου', pasTxt(prev), pasTxt(cur), dPP(prev.tot.pas, cur.tot.pas)],
    ['Πληρότητα καταγραφής', rcTxt(prev), rcTxt(cur), dPP(prev.tot.rc, cur.tot.rc)],
    ['Μέση ημερήσια ενυδάτωση (ημέρες με καταγραφή)', hyTxt(prev), hyTxt(cur), (prev.hyd.n && cur.hyd.n) ? ((cur.hyd.avg - prev.hyd.avg >= 0 ? '+' : '') + nf(cur.hyd.avg - prev.hyd.avg, 0) + ' ml') : NA],
    ['Άσκηση (καταγεγραμμένα λεπτά ανά 7 ημέρες περιόδου)', exTxt(prev), exTxt(cur), (prev.ex.covered && cur.ex.covered) ? ((cur.ex.perWeek - prev.ex.perWeek >= 0 ? '+' : '') + nf(cur.ex.perWeek - prev.ex.perWeek, 0) + ' λεπτά/εβδ.') : NA]
  ];
  [['weight', 'Βάρος', 'kg'], ['fat', 'Λίπος', '%'], ['muscle', 'Μυϊκή μάζα', 'kg']].forEach(([f, lb, u]) => {
    const a = prev.body, b = cur.body, av = a && a[f] != null ? a[f] : null, bv = b && b[f] != null ? b[f] : null;
    if (av == null && bv == null) return;
    rows.push([lb + ' (μέτρηση γραφείου)', av == null ? NA : nf(av) + ' ' + u + ' · ' + fmtShort(a.date), bv == null ? NA : nf(bv) + ' ' + u + ' · ' + fmtShort(b.date), (av == null || bv == null) ? NA : ((bv - av >= 0 ? '+' : '') + nf(bv - av) + ' ' + u)]);
  });
  return rows;
}
const COMPARE_NOTE = 'Η σύγκριση γίνεται σε ημερήσιους μέσους όρους ή σε αναγωγή ανά εβδομάδα, επειδή οι περίοδοι έχουν διαφορετική διάρκεια. Οι ημέρες χωρίς καταγραφή δεν θεωρούνται μηδενική τιμή. Τα PAS και RC συγκρίνονται σε ποσοστιαίες μονάδες (π.μ.). Οι μεταβολές είναι περιγραφικές και δεν αποτελούν αξιολόγηση επιτυχίας ή αποτυχίας.';
function compareCard() {
  const pl = periodsList(), cur = pl[pl.length - 1];
  let h = '<div class="card"><h2>Σύγκριση με την προηγούμενη περίοδο</h2>';
  if (!cur) return h + '<p class="muted small">Δεν υπάρχουν ακόμη δεδομένα.</p></div>';
  const rows = compareRows(compareFor(cur.start, cur.end));
  if (!rows) return h + '<p class="muted small">Δεν υπάρχει προηγούμενη ολοκληρωμένη περίοδος για σύγκριση. Η σύγκριση θα εμφανιστεί μετά από τουλάχιστον ένα ολοκληρωμένο ραντεβού.</p></div>';
  h += '<div style="overflow-x:auto"><table class="cmp"><thead><tr><th></th><th>Προηγούμενη</th><th>Τρέχουσα</th><th>Μεταβολή</th></tr></thead><tbody>' +
    rows.map(r => '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td></tr>').join('') + '</tbody></table></div>';
  return h + '<p class="muted small" style="margin:8px 0 0">' + esc(COMPARE_NOTE) + '</p></div>';
}

/* ---------- ημερολόγιο συνολικής εικόνας (εντός της καρτέλας Σήμερα) ---------- */
function calCell(k) {
  const t = todayKey(), future = k > t, pre = k < S.firstUse, s = dayStats(k), l = S.logs[k] || {};
  const hasW = S.workouts.some(w => w.date === k), water = l.water || 0;
  let v, cls = '', lab;
  if (future) { v = 'μελ.'; cls = 'fut'; lab = 'μελλοντική ημερομηνία'; }
  else if (pre) { v = '·'; cls = 'fut'; lab = 'μη διαθέσιμο (πριν τη χρήση της εφαρμογής)'; }
  else if (s.rec === 0) { v = '–'; cls = 'emp'; lab = 'χωρίς καταγραφή γευμάτων'; }
  else { v = nf(s.pas, 0) + '%'; lab = 'σκορ ' + nf(s.pas) + '%'; }
  const rc = (future || pre) ? '' : s.rec + '/' + (s.planned == null ? '?' : s.planned);
  const ic = (future || pre) ? '' : (hasW ? '🏃' : (l.rest ? '🏃0' : '')) + (water > 0 ? '💧' : '');
  return { v, cls, rc, ic, lab: lab + (hasW ? ' · άσκηση' : '') + (water > 0 ? ' · ενυδάτωση' : ''), future };
}
function calendarCard(k) {
  const DN = ['Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα', 'Κυ'], anchor = ui.calAnchor || k, month = ui.calMode === 'month';
  let keys, title, used;
  if (month) {
    const d = parseKey(anchor), y = d.getFullYear(), m = d.getMonth(), first = dkey(new Date(y, m, 1)), last = dkey(new Date(y, m + 1, 0));
    keys = rangeKeys(weekStart(first), addDays(weekStart(last), 6));
    title = parseKey(first).toLocaleDateString('el-GR', { month: 'long', year: 'numeric' });
    used = rangeKeys(first, last).filter(x => x <= todayKey() && x >= S.firstUse);
  } else {
    const ws = weekStart(anchor); keys = rangeKeys(ws, addDays(ws, 6));
    title = 'Εβδομάδα ' + fmtShort(ws) + ' – ' + fmtShort(addDays(ws, 6));
    used = keys.filter(x => x <= todayKey() && x >= S.firstUse);
  }
  const T = sumStats(used), mIdx = month ? parseKey(anchor).getMonth() : null;
  let h = '<div class="card"><div class="row between"><button data-act="cal-prev" aria-label="Προηγούμενο">‹</button><b style="text-transform:capitalize;text-align:center">' + esc(title) + '</b><button data-act="cal-next" aria-label="Επόμενο">›</button></div>';
  h += '<div class="row" style="margin-top:8px"><button class="chip grow" data-act="cal-mode" data-v="week" aria-pressed="' + !month + '">Εβδομάδα</button><button class="chip grow" data-act="cal-mode" data-v="month" aria-pressed="' + month + '">Μήνας</button></div>';
  h += '<div class="row between" style="margin-top:8px"><span>Σκορ εφαρμογής διαιτολογίου</span><b>' + (T.pas == null ? 'Χωρίς καταγραφή' : pctTxt(T.pas)) + '</b></div>';
  h += '<div class="row between"><span>Πληρότητα καταγραφής</span><b>' + (T.planned == null ? 'Μη διαθέσιμο' : T.rec + '/' + T.planned + ' (' + nf(T.rc) + '%)') + '</b></div>';
  h += '<div class="week cal" role="list" style="margin-top:8px">' + DN.map(x => '<span class="dn hd">' + x + '</span>').join('');
  keys.forEach(d => {
    if (month && parseKey(d).getMonth() !== mIdx) { h += '<span></span>'; return; }
    const c = calCell(d), num = parseKey(d).getDate();
    h += '<button role="listitem" class="wd ' + c.cls + (d === k ? ' sel' : '') + '" ' + (c.future ? 'disabled ' : '') + 'data-act="goto-day" data-k="' + d + '" aria-label="' + esc(fmtLong(d) + ': ' + c.lab) + '"><span class="dn">' + (month ? num : '') + '</span><span class="dv">' + c.v + '</span><span class="dc">' + (month ? '' : c.rc) + '</span><span class="di">' + c.ic + '</span></button>';
  });
  h += '</div><p class="muted small" style="margin:8px 0 0">«–» χωρίς καταγραφή · «μελ.» μελλοντική ημέρα · «·» πριν τη χρήση · 🏃 άσκηση · 🏃0 δήλωσα ότι δεν έκανα άσκηση · 💧 ενυδάτωση. Πάτα μια ημέρα για να ανοίξει η καταγραφή της.</p></div>';
  return h;
}
A['cal-prev'] = () => { const a = ui.calAnchor || ui.day; ui.calAnchor = ui.calMode === 'month' ? dkey(new Date(parseKey(a).getFullYear(), parseKey(a).getMonth() - 1, 1)) : addDays(a, -7); render(true); };
A['cal-next'] = () => {
  const a = ui.calAnchor || ui.day, n = ui.calMode === 'month' ? dkey(new Date(parseKey(a).getFullYear(), parseKey(a).getMonth() + 1, 1)) : addDays(a, 7);
  const lim = ui.calMode === 'month' ? dkey(new Date(parseKey(todayKey()).getFullYear(), parseKey(todayKey()).getMonth(), 1)) : weekStart(todayKey());
  if ((ui.calMode === 'month' ? dkey(new Date(parseKey(n).getFullYear(), parseKey(n).getMonth(), 1)) : weekStart(n)) > lim) return;
  ui.calAnchor = n; render(true);
};
A['cal-mode'] = el => { ui.calMode = el.dataset.v; render(true); };

/* ---------- γράφημα ράβδων (ενυδάτωση / άσκηση) ---------- */
function barChart(pts, unit) { // pts: [{k, v|null, zero?}] — v=null: χωρίς καταγραφή (κενό), zero: ρητή μηδενική τιμή
  const W = 320, H = 130, p = { l: 6, r: 6, t: 14, b: 22 }, n = pts.length;
  const max = Math.max(1, ...pts.map(q => q.v || 0)), bw = (W - p.l - p.r) / n;
  let g = '';
  pts.forEach((q, i) => {
    const x = p.l + i * bw, cx = x + bw / 2;
    if (q.v) { const hh = (q.v / max) * (H - p.t - p.b); g += '<rect class="bar" x="' + (x + bw * 0.15).toFixed(1) + '" y="' + (H - p.b - hh).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="2"><title>' + esc(fmtShort(q.k) + ': ' + nf(q.v, 0) + ' ' + unit) + '</title></rect>'; }
    else if (q.zero) g += '<circle class="bz" cx="' + cx.toFixed(1) + '" cy="' + (H - p.b - 3) + '" r="2.5"><title>' + esc(fmtShort(q.k) + ': δήλωσε ότι δεν έκανε άσκηση') + '</title></circle>';
    else g += '<line class="bn" x1="' + (cx - 2).toFixed(1) + '" x2="' + (cx + 2).toFixed(1) + '" y1="' + (H - p.b - 3) + '" y2="' + (H - p.b - 3) + '"/>';
  });
  const lbl = '<text x="' + p.l + '" y="' + (H - 6) + '">' + esc(fmtShort(pts[0].k)) + '</text><text x="' + (W - p.r) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(fmtShort(pts[n - 1].k)) + '</text><text x="' + p.l + '" y="10">μέγ. ' + nf(max, 0) + ' ' + unit + '</text>';
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ημερήσιο γράφημα σε ' + esc(unit) + '">' + g + lbl + '</svg>';
}
const rangeChips = () => '<div class="chips" style="margin-bottom:8px">' + [7, 14, 30].map(n => '<button class="chip" data-act="stat-range" data-v="' + n + '" aria-pressed="' + (ui.statRange === n) + '">' + n + ' ημέρες</button>').join('') + '</div>';
A['stat-range'] = el => { ui.statRange = parseInt(el.dataset.v, 10); render(true); };
function statKeys() { const t = todayKey(), a = addDays(t, -(ui.statRange - 1)); return { keys: rangeKeys(a < S.firstUse ? S.firstUse : a, t), asked: ui.statRange }; }

function hydrationStatsCard() {
  const { keys, asked } = statKeys(), h = hydStats(keys);
  let out = '<div class="card"><h2>Στατιστικά ενυδάτωσης</h2>' + rangeChips();
  if (keys.length < asked) out += '<p class="muted small">Η εφαρμογή χρησιμοποιείται μόνο ' + keys.length + (keys.length === 1 ? ' ημέρα' : ' ημέρες') + '. Εμφανίζονται οι διαθέσιμες.</p>';
  if (!h.n) return out + '<p class="muted">Δεν υπάρχουν καταγραφές ενυδάτωσης στο διάστημα αυτό.</p></div>';
  out += '<div class="kv"><span>Ημέρες με καταγραφή</span><b>' + h.n + ' από ' + h.days + '</b><span>Μέση ημερήσια ποσότητα</span><b>' + esc(fmtVol(h.avg)) + '</b><span>Μέγιστη</span><b>' + esc(fmtVol(h.max)) + '</b><span>Ελάχιστη</span><b>' + esc(fmtVol(h.min)) + '</b></div>';
  out += barChart(keys.map(k => ({ k, v: (S.logs[k] || {}).water || null })), 'ml');
  return out + '<p class="muted small" style="margin:6px 0 0">Οι ημέρες χωρίς καταγραφή (κενά στο γράφημα) δεν υπολογίζονται ως μηδενική ποσότητα. Ο μέσος όρος αφορά μόνο τις ημέρες με καταγραφή.</p></div>';
}
function exerciseStatsCard() {
  const { keys, asked } = statKeys(), e = exStats(keys);
  let out = '<div class="card"><h2>Στατιστικά άσκησης</h2>' + rangeChips();
  if (keys.length < asked) out += '<p class="muted small">Η εφαρμογή χρησιμοποιείται μόνο ' + keys.length + (keys.length === 1 ? ' ημέρα' : ' ημέρες') + '. Εμφανίζονται οι διαθέσιμες.</p>';
  if (!e.covered) return out + '<p class="muted">Δεν υπάρχει καταγραφή άσκησης στο διάστημα αυτό.</p></div>';
  out += '<div class="kv"><span>Ημέρες με άσκηση</span><b>' + e.exDays + ' από ' + e.days + '</b><span>Συνεδρίες</span><b>' + e.sessions + '</b><span>Συνολικά λεπτά</span><b>' + e.minutes + '</b><span>Μέση διάρκεια συνεδρίας</span><b>' + (e.avgMin == null ? '–' : nf(e.avgMin, 0) + ' λεπτά') + '</b>' +
    '<span>Αναγωγή ανά 7 ημέρες</span><b>' + nf(e.perWeek, 0) + ' λεπτά · ' + nf(e.sessPerWeek, 1) + ' συνεδρίες</b><span>Κάλυψη δεδομένων</span><b>' + e.covered + ' από ' + e.days + ' ημέρες</b></div>';
  out += barChart(keys.map(k => { const m = S.workouts.filter(w => w.date === k).reduce((a, w) => a + (w.min || 0), 0); return { k, v: m || null, zero: !m && !!(S.logs[k] || {}).rest }; }), 'λεπτά');
  if (e.byType.length) out += '<table class="cmp" style="margin-top:8px"><thead><tr><th>Είδος</th><th>Συνεδρίες</th><th>Λεπτά</th></tr></thead><tbody>' + e.byType.map(o => '<tr><th>' + esc(o.type) + '</th><td>' + o.n + '</td><td>' + o.min + '</td></tr>').join('') + '</tbody></table>';
  return out + '<p class="muted small" style="margin:6px 0 0">Η «κάλυψη» δείχνει σε πόσες ημέρες έχεις καταγράψει άσκηση ή δηλώσει ότι δεν έκανες. Μια ημέρα χωρίς καταγραφή δεν σημαίνει αδράνεια· η αναγωγή αφορά μόνο όσα καταγράφηκαν.</p></div>';
}

/* ---------- σημειώσεις επόμενου ραντεβού ---------- */
function notesCard() {
  const n = S.nextNote ? S.nextNote.text : '';
  let h = '<div class="card"><h2>Τι θέλω να συζητήσω με τον διαιτολόγο μου;</h2><textarea id="nnote" data-in="nextnote" maxlength="4000" placeholder="Γράψε εδώ ό,τι θες να θυμηθείς για το επόμενο ραντεβού (προαιρετικά)…">' + esc(n) + '</textarea>' +
    '<p class="muted small" style="margin:6px 0 0">Αποθηκεύεται αυτόματα στη συσκευή σου και περιλαμβάνεται στην αναφορά PDF μόνο αν εσύ την κοινοποιήσεις.</p>';
  if (S.noteHistory.length) {
    h += '<details style="margin-top:8px"><summary>Σημειώσεις προηγούμενων συνεδριών (' + S.noteHistory.length + ')</summary>' + S.noteHistory.slice().reverse().map(x => '<div class="item"><div class="muted small">Για το ραντεβού ' + esc(x.for ? fmtFull(x.for) : '') + '</div><div style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(x.text) + '</div></div>').join('') + '</details>';
  }
  return h + '</div>';
}
INPUT.nextnote = el => { const t = el.value; S.nextNote = t.trim() ? { text: t.slice(0, 4000), updated: todayKey() } : null; save(); };
