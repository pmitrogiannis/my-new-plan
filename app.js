'use strict';
/* Τα στοιχεία επικοινωνίας του γραφείου (όνομα, email, τηλέφωνο, Viber) ορίζονται από τον διαιτολόγο
   στο αρχείο office-config.js και δεν περιέχονται σε αυτόν τον κώδικα. */
const OFFICE = Object.assign({ name: '', email: '', phone: '', viber: '', address: 'Περιάνδρου 1, Κόρινθος' }, window.OFFICE_CONFIG || {});
const APP_NAME = 'selfMIC Method';

/* ---------- βοηθητικά ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const pad = n => String(n).padStart(2, '0');
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dkey(d); };
const todayKey = () => dkey(new Date());
const fmtLong = k => parseKey(k).toLocaleDateString('el-GR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = k => parseKey(k).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' });
const fmtFull = k => parseKey(k).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
const parseNum = s => { const v = parseFloat(String(s ?? '').replace(',', '.')); return isNaN(v) ? null : v; };
const nf = (v, d = 1) => v == null ? '–' : Number(v).toLocaleString('el-GR', { maximumFractionDigits: d });
const weekStart = k => addDays(k, -((parseKey(k).getDay() + 6) % 7)); // Δευτέρα

/* ---------- καταστάσεις γευμάτων και βαθμοί ---------- */
const ST = {
  ok:   { pts: 100, short: 'Ακολούθησα',      full: 'Ακολούθησα το προγραμματισμένο γεύμα',          ic: '✓', cls: 'g1' },
  eq:   { pts: 100, short: 'Ισοδύναμο',       full: 'Έκανα ισοδύναμη αντικατάσταση',                  ic: '⇄', cls: 'g1' },
  add:  { pts: 75,  short: '+ Κάτι επιπλέον', full: 'Πρόσθεσα κάτι στο γεύμα',                        ic: '＋', cls: 'g2' },
  diff: { pts: 50,  short: 'Άλλη επιλογή',    full: 'Έκανα διαφορετική επιλογή',                      ic: '↔', cls: 'g2' },
  none: { pts: 0,   short: 'Δεν το έφαγα',    full: 'Δεν κατανάλωσα το γεύμα',                        ic: '–', cls: 'g3' }
};
const ST_ORDER = ['ok', 'eq', 'add', 'diff', 'none'];
const SCORE_NOTE = 'Οι βαθμοί είναι συμβατικές τιμές και όχι επικυρωμένο μέτρο διατροφικής ποιότητας, επάρκειας ή επιτυχίας.';

/* ---------- αποθήκευση (localStorage για δεδομένα, IndexedDB για αρχεία) ---------- */
const KEY = 'dietApp.v1';
const STATE_VERSION = 2;
const defaults = () => ({
  v: STATE_VERSION,
  firstUse: todayKey(),
  settings: {
    clientName: '', officeName: OFFICE.name, officeEmail: OFFICE.email, officePhone: OFFICE.phone,
    meals: ['Πρωινό', 'Δεκατιανό', 'Μεσημεριανό', 'Απογευματινό', 'Βραδινό'].map(n => ({ id: uid(), name: n, plan: '' })),
    lastSent: ''
  },
  appt: null,            // {dt:'YYYY-MM-DDTHH:MM', place:'', note:''}  (ώρα Ελλάδας)
  apptPast: [],          // ημερομηνίες προηγούμενων ραντεβού 'YYYY-MM-DD'
  logs: {},              // 'YYYY-MM-DD': { m:{[mealId]:{s,t,n}}, note, pd, rest, water }
  workouts: [],          // {id,date,type,min,rpe,note}
  body: [],              // {id,date,weight,fat,muscle,water,visceral,note,fileId,src?,pkg?}
  plan: null,            // {id,issued,meals:[{id,name}],days:[{label,cells:{[mealId]:text}}]}
  pkgs: [],              // ids αρχείων γραφείου που έχουν εισαχθεί
  files: []              // {id,kind,name,type,size,added,src?}
});
/* Μετάβαση παλιών δεδομένων στο νέο μοντέλο (χωρίς απώλεια καταγραφών) */
function migrate(o) {
  const d = defaults();
  const s = { ...d, ...o, settings: { ...d.settings, ...(o.settings || {}) } };
  if ((o.v || 1) < 2) {
    const map = { ok: 'ok', sub: 'diff', skip: 'none' }; // «Το αντικατέστησα» ΔΕΝ γίνεται ισοδύναμο αυτόματα
    Object.values(s.logs || {}).forEach(l => {
      Object.values(l.m || {}).forEach(e => { if (e && map[e.s]) e.s = map[e.s]; });
      if (l.pd === -1) delete l.pd; // η παλιά επιλογή «Εκτός προγράμματος» καταργήθηκε
    });
  }
  if (!o.firstUse) {
    const ds = Object.keys(s.logs || {}).concat((s.workouts || []).map(w => w.date)).filter(Boolean).sort();
    s.firstUse = ds.length ? ds[0] : todayKey();
  }
  s.v = STATE_VERSION;
  if (!Array.isArray(s.apptPast)) s.apptPast = [];
  return s;
}
let persistOK = true;
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { /* αγνόησε */ }
  return defaults();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); persistOK = true; } catch (e) { persistOK = false; } }
function probeStorage() { try { localStorage.setItem('_p', '1'); localStorage.removeItem('_p'); return true; } catch (e) { return false; } }
const idb = {
  db: null, mem: new Map(),
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('dietAppFiles', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('f');
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = () => res(); r.onblocked = () => res();
      } catch (e) { res(); }
    });
  },
  put(id, blob) {
    this.mem.set(id, blob);
    return new Promise(res => {
      if (!this.db) return res();
      try { const t = this.db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, id); t.oncomplete = () => res(); t.onerror = () => res(); t.onabort = () => res(); } catch (e) { res(); }
    });
  },
  get(id) {
    if (this.mem.has(id)) return Promise.resolve(this.mem.get(id));
    return new Promise(res => {
      if (!this.db) return res(null);
      try { const q = this.db.transaction('f').objectStore('f').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); }
    });
  },
  del(id) {
    this.mem.delete(id);
    return new Promise(res => {
      if (!this.db) return res();
      try { const t = this.db.transaction('f', 'readwrite'); t.objectStore('f').delete(id); t.oncomplete = () => res(); t.onerror = () => res(); } catch (e) { res(); }
    });
  },
  clear() {
    this.mem.clear();
    return new Promise(res => {
      if (!this.db) return res();
      try { const t = this.db.transaction('f', 'readwrite'); t.objectStore('f').clear(); t.oncomplete = () => res(); t.onerror = () => res(); } catch (e) { res(); }
    });
  }
};
let askedPersist = false;
function askPersist() {
  if (askedPersist) return; askedPersist = true;
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {}
}

/* ---------- κατάσταση ---------- */
let S = load();
const ui = { tab: 'today', day: todayKey(), wType: '', repFrom: '', repTo: '', installDismissed: false };
const TABS = [
  ['today', '🍽️', 'Σήμερα'], ['plan', '📋', 'Πρόγραμμα'], ['water', '💧', 'Ενυδάτωση'],
  ['body', '⚖️', 'Σώμα'], ['move', '🏃', 'Άσκηση'], ['appt', '📅', 'Ραντεβού']
];
const WTYPES = ['Περπάτημα', 'Τρέξιμο', 'Ποδήλατο', 'Βάρη / ενδυνάμωση', 'Κολύμβηση', 'Γυμναστήριο / group', 'Άλλο'];
const GLASS_ML = 250;

/* ---------- μικρά UI εργαλεία ---------- */
function openModal(html, tall) {
  $('#modal').innerHTML = '<div class="modal-bg" data-act="close-modal"><div class="modal' + (tall ? ' tall' : '') + '" role="dialog" aria-modal="true" data-stop="1">' + html + '</div></div>';
}
function closeModal() { const old = $('#modal').querySelector('img[data-blob]'); if (old) try { URL.revokeObjectURL(old.src); } catch (e) {} $('#modal').innerHTML = ''; }
function confirmBox(msg, okLabel = 'Ναι') {
  return new Promise(res => {
    openModal('<p>' + esc(msg) + '</p><div class="row" style="margin-top:12px"><button class="grow" id="cNo">Άκυρο</button><button class="grow pri" id="cYes">' + esc(okLabel) + '</button></div>');
    $('#cNo').onclick = () => { closeModal(); res(false); };
    $('#cYes').onclick = () => { closeModal(); res(true); };
  });
}
function toast(msg) {
  const t = document.createElement('div');
  t.textContent = msg; t.setAttribute('role', 'status');
  t.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#1d2b28;color:#fff;padding:10px 16px;border-radius:14px;z-index:60;font-size:.9rem;max-width:92%;text-align:center';
  document.body.appendChild(t); setTimeout(() => t.remove(), 3600);
}
function download(name, content, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Αντιγράφηκε'); return true; } catch (e) { toast('Δεν επιτράπηκε η αντιγραφή.'); return false; }
}
const allMeals = () => (S.plan ? S.plan.meals : []).concat(S.settings.meals);
const mealName = id => { const m = allMeals().find(x => x.id === id); return m ? m.name : ''; };

/* ---------- ραντεβού και ημερολόγιο (.ics) ---------- */
const APPT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
function apptInfo() {
  if (!S.appt || !APPT_RE.test(S.appt.dt || '')) return null;
  const d = new Date(S.appt.dt); if (isNaN(d)) return null;
  const now = new Date();
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  const time = d.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit' });
  const when = d.toLocaleDateString('el-GR', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + time;
  let rel;
  if (days < 0) rel = 'Το ραντεβού έχει περάσει'; else if (days === 0) rel = (d < now ? 'Το ραντεβού ήταν σήμερα' : 'Σήμερα στις ' + time); else if (days === 1) rel = 'Αύριο στις ' + time; else rel = 'Σε ' + days + ' ημέρες';
  return { d, days, when, rel, time, key: S.appt.dt.slice(0, 10) };
}
/* Η ώρα του ραντεβού ερμηνεύεται πάντα ως ώρα Ελλάδας (Europe/Athens), ανεξάρτητα από τη ζώνη της συσκευής */
function athensOffsetMin(utcMs) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Athens', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = {}; f.formatToParts(new Date(utcMs)).forEach(x => { p[x.type] = x.value; });
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs) / 60000);
}
function athensToUTC(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = athensOffsetMin(guess); const utc = guess - off * 60000;
  off = athensOffsetMin(utc); return guess - off * 60000;
}
/* Κανόνας υπενθύμισης: ραντεβού έως 12:00 → 20:00 την προηγούμενη ημέρα· μετά τις 12:00 → 09:00 την ίδια ημέρα */
function alarmFor(dt) {
  const m = APPT_RE.exec(dt); if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const early = h < 12 || (h === 12 && mi === 0);
  let ay = y, am = mo, ad = d, ah = 9;
  if (early) { const p = new Date(Date.UTC(y, mo - 1, d - 1)); ay = p.getUTCFullYear(); am = p.getUTCMonth() + 1; ad = p.getUTCDate(); ah = 20; }
  return { early, utcMs: athensToUTC(ay, am, ad, ah, 0), local: ay + '-' + pad(am) + '-' + pad(ad) + ' ' + pad(ah) + ':00' };
}
function icsFold(line) { // RFC 5545: έως 75 octets ανά γραμμή, χωρίς να σπάει χαρακτήρας UTF-8
  const enc = new TextEncoder(), out = []; let cur = '', bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) { out.push(cur); cur = ' ' + ch; bytes = 1 + n; } else { cur += ch; bytes += n; }
  }
  out.push(cur); return out.join('\r\n');
}
function makeICS(dt) {
  const m = APPT_RE.exec(dt); const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const loc = x => x.getUTCFullYear() + pad(x.getUTCMonth() + 1) + pad(x.getUTCDate()) + 'T' + pad(x.getUTCHours()) + pad(x.getUTCMinutes()) + '00';
  const utc = x => x.getUTCFullYear() + pad(x.getUTCMonth() + 1) + pad(x.getUTCDate()) + 'T' + pad(x.getUTCHours()) + pad(x.getUTCMinutes()) + pad(x.getUTCSeconds()) + 'Z';
  const start = new Date(Date.UTC(y, mo - 1, d, h, mi)), end = new Date(Date.UTC(y, mo - 1, d, h, mi + 45));
  const al = alarmFor(dt);
  const t = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//selfMIC Method//EL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Athens',
    'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300', 'TZNAME:EEST', 'DTSTART:19700329T030000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200', 'TZNAME:EET', 'DTSTART:19701025T040000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
    'END:VTIMEZONE', 'BEGIN:VEVENT',
    'UID:' + uid() + '@selfmic-method', 'DTSTAMP:' + utc(new Date()),
    'DTSTART;TZID=Europe/Athens:' + loc(start), 'DTEND;TZID=Europe/Athens:' + loc(end),
    'SUMMARY:' + t('Ραντεβού με Διαιτολόγο'), 'LOCATION:' + t(OFFICE.address), 'DESCRIPTION:' + t('Ραντεβού με Διαιτολόγο – ' + APP_NAME),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + t('Ραντεβού με Διαιτολόγο'), 'TRIGGER;VALUE=DATE-TIME:' + utc(new Date(al.utcMs)), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
/* Προηγούμενο ραντεβού = η πιο πρόσφατη ημερομηνία ραντεβού που έχει ήδη περάσει */
function prevApptKey() {
  const c = (S.apptPast || []).slice(); const ai = apptInfo(); if (ai && ai.days < 0) c.push(ai.key);
  const t = todayKey(); const past = c.filter(k => k <= t).sort();
  return past.length ? past[past.length - 1] : '';
}
function rememberAppt(newDt) {
  const ai = apptInfo(); if (!ai || ai.days >= 0) return;
  if (newDt && newDt.slice(0, 10) === ai.key) return;
  S.apptPast = S.apptPast || []; if (!S.apptPast.includes(ai.key)) S.apptPast.push(ai.key);
}

/* ---------- γράφημα ---------- */
function chart(points, unit) {
  if (points.length < 2) return '<p class="muted small">Χρειάζονται τουλάχιστον 2 μετρήσεις για να σχεδιαστεί γράφημα.</p>';
  const W = 320, H = 150, p = { l: 38, r: 12, t: 12, b: 24 };
  const xs = points.map(q => parseKey(q.k).getTime()), ys = points.map(q => q.v);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const padY = (y1 - y0) * 0.15; y0 -= padY; y1 += padY;
  const X = x => p.l + (x1 === x0 ? 0 : (x - x0) / (x1 - x0)) * (W - p.l - p.r);
  const Y = y => H - p.b - (y - y0) / (y1 - y0) * (H - p.t - p.b);
  const path = points.map((q, i) => (i ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(q.v).toFixed(1)).join(' ');
  const dots = points.map((q, i) => '<circle class="pt" cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(q.v).toFixed(1) + '" r="3.5"><title>' + esc(fmtShort(q.k) + ': ' + nf(q.v) + ' ' + unit) + '</title></circle>').join('');
  const lblStart = '<text x="' + p.l + '" y="' + (H - 6) + '">' + esc(fmtShort(points[0].k)) + '</text>';
  const lblEnd = '<text x="' + (W - p.r) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(fmtShort(points[points.length - 1].k)) + '</text>';
  const g = [y0 + padY, y1 - padY].map(v => '<line class="gl" x1="' + p.l + '" x2="' + (W - p.r) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text x="' + (p.l - 4) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + nf(v) + '</text>').join('');
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Γράφημα εξέλιξης σε ' + esc(unit) + '">' + g + '<path class="ln" d="' + path + '"/>' + dots + lblStart + lblEnd + '</svg>';
}

/* ---------- γεύματα της ημέρας και βαθμολόγηση ---------- */
const dayPd = k => { const l = S.logs[k]; return l && typeof l.pd === 'number' && l.pd >= 0 ? l.pd : null; };
/* Τα γεύματα που προβλέπονται για την ημερολογιακή ημέρα k (με το κείμενο της ημέρας διαιτολογίου, αν έχει επιλεγεί) */
function dayMeals(k) {
  if (!S.plan) return S.settings.meals.map(m => ({ id: m.id, name: m.name, plan: m.plan || '' }));
  const pd = dayPd(k), day = pd != null ? S.plan.days[pd] : null;
  const all = S.plan.meals.map(m => ({ id: m.id, name: m.name, plan: day ? (day.cells[m.id] || '') : '' }));
  if (day) { const withText = all.filter(m => m.plan.trim()); if (withText.length) return withText; }
  return all;
}
const mealPts = e => (e && ST[e.s]) ? ST[e.s].pts : null;
function dayStats(k) {
  const meals = dayMeals(k), planned = meals.length || null, l = S.logs[k] || {};
  let rec = 0, pts = 0; const counts = { ok: 0, eq: 0, add: 0, diff: 0, none: 0 };
  meals.forEach(m => { const e = l.m && l.m[m.id]; const p = mealPts(e); if (p != null) { rec++; pts += p; counts[e.s]++; } });
  return { k, planned, rec, pts, counts, pas: rec ? pts / rec : null, rc: planned ? rec / planned * 100 : null };
}
/* Συγκεντρωτικά από τα ΣΥΝΟΛΙΚΑ πλήθη (όχι μέσος όρος ημερήσιων ποσοστών) */
function sumStats(keys) {
  let planned = 0, rec = 0, pts = 0, unknown = false; const counts = { ok: 0, eq: 0, add: 0, diff: 0, none: 0 };
  keys.forEach(k => {
    const s = dayStats(k); if (s.planned == null) { unknown = true; return; }
    planned += s.planned; rec += s.rec; pts += s.pts; ST_ORDER.forEach(x => { counts[x] += s.counts[x]; });
  });
  return { planned: unknown || !keys.length ? null : planned, rec, pts, counts, pas: rec ? pts / rec : null, rc: !unknown && planned ? rec / planned * 100 : null };
}
/* Εβδομάδα Δευτέρα–Κυριακή. Μελλοντικές ημέρες και ημέρες πριν την πρώτη χρήση εξαιρούνται από τα σύνολα. */
function weekStats(anyDay) {
  const ws = weekStart(anyDay), t = todayKey(), days = [], used = [];
  for (let i = 0; i < 7; i++) {
    const k = addDays(ws, i), future = k > t, pre = k < S.firstUse, s = dayStats(k);
    days.push({ ...s, future, pre, empty: !future && !pre && s.rec === 0 });
    if (!future && !pre) used.push(k);
  }
  return { ws, we: addDays(ws, 6), days, ...sumStats(used) };
}
const pctTxt = v => v == null ? '–' : nf(v) + '%';

/* ---------- προβολές ---------- */
function headerHTML() {
  return '<header class="top"><img src="icon-192.png" alt="" width="36" height="36"><span class="brand">' + esc(APP_NAME) + '</span></header>';
}
function dayPickCard(k) {
  const N = S.plan ? S.plan.days.length : 7, cur = dayPd(k);
  let h = '<div class="card"><div class="small muted" style="margin-bottom:6px">Ακολουθώ την:</div><div class="days7" style="grid-template-columns:repeat(' + Math.min(N, 7) + ',1fr)" role="group" aria-label="Ημέρα διαιτολογίου">';
  for (let i = 0; i < N; i++) h += '<button class="chip" data-act="plan-day" data-v="' + i + '" aria-pressed="' + (cur === i) + '" aria-label="' + (i + 1) + 'η ημέρα">' + (i + 1) + 'η</button>';
  return h + '</div><div class="small muted" style="margin-top:6px;text-align:right">ημέρα</div></div>';
}
function scoreCard(k) {
  const s = dayStats(k);
  let h = '<div class="card"><div class="row between"><b>Σκορ εφαρμογής διαιτολογίου</b><button class="link" data-act="legend" aria-label="Πώς υπολογίζεται">ℹ️ Πώς υπολογίζεται</button></div>';
  if (s.pas == null) h += '<p class="muted" style="margin:6px 0 0">Χωρίς καταγραφή</p>';
  else h += '<div class="score"><span class="big">' + nf(s.pas) + '%</span><span class="muted small">από ' + s.rec + ' καταγεγραμμένα γεύματα</span></div><div class="progress"><i style="width:' + Math.min(100, s.pas) + '%"></i></div>';
  h += '<div class="row between" style="margin-top:12px"><span>Πληρότητα καταγραφής</span><b>' + (s.planned == null ? 'Μη διαθέσιμο' : s.rec + '/' + s.planned + ' γεύματα (' + nf(s.rc) + '%)') + '</b></div>';
  if (s.planned != null) h += '<div class="progress soft"><i style="width:' + Math.min(100, s.rc) + '%"></i></div>';
  return h + '</div>';
}
function weekCard(k) {
  const w = weekStats(k), DN = ['Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα', 'Κυ'];
  let h = '<div class="card"><div class="row between"><b>Εβδομάδα ' + esc(fmtShort(w.ws)) + ' – ' + esc(fmtShort(w.we)) + '</b></div>';
  h += '<div class="row between" style="margin-top:6px"><span>Σκορ εφαρμογής διαιτολογίου</span><b>' + (w.pas == null ? 'Χωρίς καταγραφή' : pctTxt(w.pas)) + '</b></div>';
  h += '<div class="row between"><span>Πληρότητα καταγραφής</span><b>' + (w.planned == null ? 'Μη διαθέσιμο' : w.rec + '/' + w.planned + ' (' + nf(w.rc) + '%)') + '</b></div>';
  h += '<div class="week" role="list">' + w.days.map((d, i) => {
    let v, cls = '';
    if (d.future) { v = 'μελ.'; cls = 'fut'; } else if (d.pre) { v = '·'; cls = 'fut'; } else if (d.empty) { v = '–'; cls = 'emp'; } else v = Math.round(d.pas) + '%';
    return '<button role="listitem" class="wd ' + cls + (d.k === k ? ' sel' : '') + '" data-act="goto-day" data-k="' + d.k + '" aria-label="' + esc(fmtLong(d.k)) + '"><span class="dn">' + DN[i] + '</span><span class="dv">' + v + '</span><span class="dc">' + (d.future || d.pre ? '' : d.rec + '/' + (d.planned == null ? '?' : d.planned)) + '</span></button>';
  }).join('') + '</div><p class="muted small" style="margin:8px 0 0">«–» = χωρίς καταγραφή · «μελ.» = μελλοντική ημέρα</p></div>';
  return h;
}
function exerciseCard(k) {
  const l = S.logs[k] || {}, ws = S.workouts.filter(w => w.date === k);
  let h = '<div class="card"><h2>Άσκηση της ημέρας</h2>';
  ws.forEach(w => h += '<div class="item row"><div class="grow"><b>' + esc(w.type) + '</b> · ' + w.min + ' λεπτά' + (w.rpe != null ? ' · ένταση ' + w.rpe + '/10' : '') + '</div><button data-act="del-workout" data-id="' + w.id + '" aria-label="Διαγραφή">🗑</button></div>');
  if (l.rest) h += '<div class="banner info" style="margin:0 0 8px">Σημείωσες ότι σήμερα δεν έκανες άσκηση.</div>';
  else if (!ws.length) h += '<p class="muted small">Δεν έχει καταγραφεί άσκηση για αυτή την ημέρα.</p>';
  h += '<label style="margin-top:6px">Είδος άσκησης</label><div class="chips" id="wchips">' + WTYPES.map(t => '<button type="button" class="chip" data-act="wtype" data-v="' + esc(t) + '" aria-pressed="' + (ui.wType === t) + '">' + esc(t) + '</button>').join('') + '</div>' +
    '<div id="wo-wrap"' + (ui.wType === 'Άλλο' ? '' : ' hidden') + '><label for="wo">Ποια άσκηση;</label><input type="text" id="wo" autocomplete="off"></div>' +
    '<label for="wm">Διάρκεια (λεπτά)</label><div class="row"><input type="number" class="grow" id="wm" min="1" max="600" inputmode="numeric"><button class="pri" data-act="add-workout">Προσθήκη</button></div>' +
    '<button class="full" style="margin-top:10px" data-act="rest" aria-pressed="' + !!l.rest + '">' + (l.rest ? '✓ Δεν έκανα άσκηση (πάτα για αναίρεση)' : 'Δεν έκανα άσκηση σήμερα') + '</button></div>';
  return h;
}
function vToday() {
  const k = ui.day, isToday = k === todayKey(), log = S.logs[k] || { m: {}, note: '' };
  const meals = dayMeals(k), pd = dayPd(k), ai = apptInfo();
  let h = '';
  if (ai && ai.days === 0) h += '<div class="card hl"><b>📅 Σήμερα έχεις ραντεβού' + (ai.d >= new Date() ? ' στις ' + esc(ai.time) : '') + '.</b><p class="muted" style="margin:4px 0 10px">Στείλε στον διαιτολόγο σου την αναφορά με όσα κατέγραψες.</p><button class="pri full" data-act="open-report">Αποστολή στον διαιτολόγο μου</button></div>';
  else if (ai && ai.days === 1) h += '<div class="banner warn">📅 <b>' + esc(ai.rel) + '</b> έχεις ραντεβού. Μπορείς να ετοιμάσεις την αναφορά από την καρτέλα «Ραντεβού».</div>';
  else if (ai && ai.days > 1) h += '<div class="banner info">📅 Επόμενο ραντεβού: <b>' + esc(ai.when) + '</b> (' + esc(ai.rel.toLowerCase()) + ')</div>';
  h += dayPickCard(k);
  h += '<div class="daynav"><button data-act="day-prev" aria-label="Προηγούμενη ημέρα">‹</button><div class="t"><div class="tt">' +
    (pd != null ? esc((isToday ? 'Σήμερα ακολουθείς: ' : 'Ακολούθησες: ') + (pd + 1) + 'η ημέρα') : esc('Διάλεξε ποια ημέρα του διαιτολογίου κάνεις ' + (isToday ? 'σήμερα' : 'εκείνη την ημέρα'))) +
    '</div><div class="dd">' + esc(fmtLong(k)) + '</div></div><button data-act="day-next" aria-label="Επόμενη ημέρα"' + (isToday ? ' disabled' : '') + '>›</button></div>';
  if (!isToday) h += '<p style="text-align:center"><button class="link" data-act="day-today">Μετάβαση στο σήμερα</button></p>';
  h += scoreCard(k) + weekCard(k);
  if (!meals.length) h += '<div class="card"><p>Δεν έχεις ορίσει γεύματα. Πήγαινε στο «Πρόγραμμα».</p></div>';
  meals.forEach(m => {
    const e = (log.m && log.m[m.id]) || {};
    h += '<div class="card" data-meal-card="' + m.id + '"><div class="row between"><div class="meal-name">' + esc(m.name) + '</div><button class="ibtn" data-act="legend" aria-label="Επεξήγηση επιλογών">i</button></div>' + (m.plan ? '<div class="plan">' + esc(m.plan) + '</div>' : '') +
      '<div class="seg5" role="group" aria-label="' + esc(m.name) + '">' +
      ST_ORDER.map(s => '<button class="' + ST[s].cls + '" data-act="meal" data-meal="' + m.id + '" data-v="' + s + '" aria-pressed="' + (e.s === s) + '" title="' + esc(ST[s].full) + '"><span class="ic">' + ST[s].ic + '</span><span class="lb">' + esc(ST[s].short) + '</span></button>').join('') + '</div>' +
      '<input type="text" class="mcomment" id="t-' + m.id + '" data-in="mealcomment" data-meal="' + m.id + '" value="' + esc(e.t || '') + '" placeholder="Σχόλιο (προαιρετικά)" aria-label="Σχόλιο για ' + esc(m.name) + '" autocomplete="off"></div>';
  });
  h += exerciseCard(k);
  h += '<div class="card"><label for="dnote" style="margin-top:0">Σημείωση ημέρας (προαιρετικά)</label><textarea id="dnote" data-in="daynote" placeholder="π.χ. δύσκολη μέρα, έξοδος το βράδυ, πείνα το απόγευμα…">' + esc(log.note || '') + '</textarea></div>';
  return h;
}

function vPlan() {
  const files = S.files.filter(f => f.kind === 'diet');
  const today = todayKey(), pd = dayPd(today);
  let h = '<h1>Πρόγραμμα</h1>';
  h += '<div class="card"><h2>Αρχείο προγράμματος</h2>';
  if (!files.length) h += '<p class="muted">Δεν υπάρχει ακόμη αρχείο. Όταν ο διαιτολόγος σου στείλει το αρχείο του προγράμματος, εισήγαγέ το εδώ.</p>';
  files.slice().sort((a, b) => (b.src === 'office') - (a.src === 'office') || b.added.localeCompare(a.added)).forEach(f => h += fileRow(f));
  h += '<label class="btn pri full" style="margin-top:10px">⬆ Εισαγωγή νέου αρχείου<input class="hidden-input" type="file" accept=".json,application/json" data-change="import-pkg"></label>' +
    '<label class="btn full" style="margin-top:8px">＋ Επισύναψη PDF ή φωτογραφίας<input class="hidden-input" type="file" accept="application/pdf,image/*" multiple data-change="add-file" data-kind="diet"></label></div>';
  if (S.plan) {
    h += '<div class="card">';
    if (pd != null) {
      h += '<h2>Σήμερα ακολουθείς: ' + (pd + 1) + 'η ημέρα</h2>';
      const day = S.plan.days[pd];
      S.plan.meals.forEach(m => { const t = day && day.cells[m.id]; if (t) h += '<div class="item"><b>' + esc(m.name) + '</b><div class="plan">' + esc(t) + '</div></div>'; });
      h += '<p class="muted small" style="margin:10px 0 0"><button class="link" data-act="goto-today">Άλλαξέ το από την καρτέλα Σήμερα</button></p>';
    } else {
      h += '<h2>Ημέρα διαιτολογίου</h2><p class="muted">Διάλεξε στην καρτέλα Σήμερα ποια ημέρα κάνεις.</p><button class="full" data-act="goto-today">Μετάβαση στην καρτέλα Σήμερα</button>';
    }
    h += '<button class="full" style="margin-top:10px" data-act="show-plan">Προβολή όλου του προγράμματος</button></div>';
  } else {
    h += '<div class="card"><h2>Γεύματα</h2><p class="muted small">Το αρχείο που έχεις επισυνάψει εμφανίζεται μόνο ως συνημμένο. Τα γεύματα κάθε ημέρας εμφανίζονται αυτόματα μόνο όταν εισαγάγεις το αρχείο προγράμματος από το γραφείο. Μέχρι τότε, όρισε εδώ τα γεύματα που θες να καταγράφεις.</p>';
    S.settings.meals.forEach(m => {
      h += '<div class="item"><div class="row"><input type="text" class="grow" data-in="mealname" data-meal="' + m.id + '" value="' + esc(m.name) + '" aria-label="Όνομα γεύματος"><button data-act="del-slot" data-meal="' + m.id + '" aria-label="Διαγραφή γεύματος">🗑</button></div>' +
        '<textarea data-in="mealplan" data-meal="' + m.id + '" placeholder="Τι προβλέπει το πρόγραμμα (προαιρετικά)" aria-label="Πρόγραμμα γεύματος" style="margin-top:6px;min-height:56px">' + esc(m.plan || '') + '</textarea></div>';
    });
    h += '<button class="full" data-act="add-slot" style="margin-top:8px">＋ Προσθήκη γεύματος</button></div>';
  }
  return h;
}
function fileRow(f) {
  return '<div class="item row"><div class="grow"><div style="overflow-wrap:anywhere">' + (f.type === 'application/pdf' ? '📄 ' : f.type && f.type.startsWith('image/') ? '🖼️ ' : '📎 ') + esc(f.name) + '</div><div class="muted small">Εισήχθη ' + esc(fmtShort(f.added)) + ' · ' + nf(f.size / 1024, 0) + ' KB' + (f.src === 'office' ? ' · από το γραφείο' : '') + '</div></div>' +
    '<button data-act="open-file" data-id="' + f.id + '">Άνοιγμα</button>' + (f.src === 'office' ? '' : '<button data-act="del-file" data-id="' + f.id + '" aria-label="Διαγραφή αρχείου">🗑</button>') + '</div>';
}

function vWater() {
  const k = ui.day, isToday = k === todayKey(), ml = (S.logs[k] || {}).water || 0;
  let h = '<h1>Ενυδάτωση</h1><p class="muted">Καταγράφεις πόσο νερό ήπιες. Δεν υπάρχει στόχος ούτε βαθμολογία.</p>';
  h += '<div class="daynav"><button data-act="day-prev" aria-label="Προηγούμενη ημέρα">‹</button><div class="t"><div class="tt">' + esc(isToday ? 'Σήμερα' : fmtLong(k)) + '</div><div class="dd">' + esc(fmtLong(k)) + '</div></div><button data-act="day-next" aria-label="Επόμενη ημέρα"' + (isToday ? ' disabled' : '') + '>›</button></div>';
  h += '<div class="card" style="text-align:center"><div class="big">' + nf(ml, 0) + ' ml</div><div class="muted">' + nf(ml / GLASS_ML, 1) + ' ποτήρια (1 ποτήρι = ' + GLASS_ML + ' ml)</div>' +
    '<div class="row" style="justify-content:center;gap:16px;margin-top:14px"><button class="wbtn" data-act="water" data-d="-1" aria-label="Αφαίρεση ενός ποτηριού"' + (ml <= 0 ? ' disabled' : '') + '>−</button><button class="wbtn pri" data-act="water" data-d="1" aria-label="Προσθήκη ενός ποτηριού">+</button></div></div>';
  h += '<div class="card"><h2>Τελευταίες 7 ημέρες</h2>';
  for (let i = 0; i < 7; i++) { const d = addDays(todayKey(), -i), v = (S.logs[d] || {}).water || 0; h += '<div class="item row between"><span class="muted" style="text-transform:capitalize">' + esc(i === 0 ? 'Σήμερα' : fmtLong(d)) + '</span><b>' + (v ? nf(v, 0) + ' ml' : '–') + '</b></div>'; }
  return h + '</div>';
}

function bodyVals(b) {
  const p = [];
  if (b.weight != null) p.push(['Βάρος', nf(b.weight) + ' kg']); if (b.fat != null) p.push(['Λίπος', nf(b.fat) + '%']);
  if (b.muscle != null) p.push(['Μυϊκή μάζα', nf(b.muscle) + ' kg']); if (b.water != null) p.push(['Νερό', nf(b.water) + '%']);
  if (b.visceral != null) p.push(['Σπλαχνικό λίπος', nf(b.visceral)]);
  return p;
}
function vBody() {
  const rows = [...S.body].sort((a, b) => b.date.localeCompare(a.date));
  const ser = key => [...S.body].filter(b => b[key] != null).sort((a, b) => a.date.localeCompare(b.date)).map(b => ({ k: b.date, v: b[key] }));
  const last = rows[0], prev = rows[1];
  const delta = (key, unit) => { if (!last || !prev || last[key] == null || prev[key] == null) return ''; const d = last[key] - prev[key]; return d === 0 ? ' <span class="muted small">(αμετάβλητο)</span>' : ' <span class="muted small">(' + (d > 0 ? '+' : '') + nf(d) + ' ' + unit + ' από ' + esc(fmtShort(prev.date)) + ')</span>'; };
  let h = '<h1>Σύσταση σώματος</h1><p class="muted">Εδώ φαίνεται η μέτρηση που έγινε στο γραφείο. Καταχωρείται από τον/την διαιτολόγο σου και δεν επεξεργάζεται από την εφαρμογή. Η επόμενη θα προστεθεί μετά τον επανέλεγχο.</p>';
  if (!last) h += '<div class="card"><p class="muted">Δεν υπάρχει ακόμη μέτρηση. Θα εμφανιστεί όταν εισαγάγεις το αρχείο από το γραφείο (καρτέλα «Πρόγραμμα»).</p></div>';
  else {
    h += '<div class="card"><div class="row between"><h2 style="margin:0">Τελευταία μέτρηση</h2><span class="tag">🔒 από το γραφείο</span></div><p class="muted" style="margin:2px 0 10px">' + esc(fmtFull(last.date)) + '</p><div class="kv">' +
      bodyVals(last).map(([k, v]) => '<span>' + k + '</span><b>' + v + (k === 'Βάρος' ? delta('weight', 'kg') : k === 'Λίπος' ? delta('fat', '%') : k === 'Μυϊκή μάζα' ? delta('muscle', 'kg') : '') + '</b>').join('') + '</div>' +
      (last.note ? '<p class="muted small" style="margin-top:8px">' + esc(last.note) + '</p>' : '') +
      (last.fileId ? '<button class="full" style="margin-top:10px" data-act="open-file" data-id="' + last.fileId + '">📎 Άνοιγμα ανάλυσης σύστασης σώματος</button>' : '') + '</div>';
  }
  if (ser('weight').length >= 2) h += '<div class="card"><h2>Εξέλιξη βάρους</h2>' + chart(ser('weight'), 'kg') + '</div>';
  if (ser('fat').length >= 2) h += '<div class="card"><h2>Εξέλιξη λίπους</h2>' + chart(ser('fat'), '%') + '</div>';
  if (ser('muscle').length >= 2) h += '<div class="card"><h2>Εξέλιξη μυϊκής μάζας</h2>' + chart(ser('muscle'), 'kg') + '</div>';
  if (rows.length > 1) {
    h += '<div class="card"><h2>Προηγούμενες μετρήσεις</h2>';
    rows.slice(1).forEach(b => h += '<div class="item"><div class="row between"><b>' + esc(fmtFull(b.date)) + '</b>' + (b.src ? '<span class="tag">🔒</span>' : '<button data-act="del-body" data-id="' + b.id + '" aria-label="Διαγραφή μέτρησης">🗑</button>') + '</div><div class="small">' + bodyVals(b).map(([k, v]) => k + ': <b>' + v + '</b>').join(' · ') + '</div>' + (b.fileId ? '<button style="margin-top:6px" data-act="open-file" data-id="' + b.fileId + '">📎 Ανάλυση</button>' : '') + '</div>');
    h += '</div>';
  }
  return h;
}

function vMove() {
  const wkFrom = addDays(todayKey(), -6), week = S.workouts.filter(w => w.date >= wkFrom);
  const wkDays = new Set(week.map(w => w.date)).size;
  let h = '<h1>Άσκηση</h1><p class="muted">Την άσκηση την καταγράφεις για κάθε ημέρα ξεχωριστά, στην καρτέλα «Σήμερα». Πάτα μια ημέρα για να την ανοίξεις.</p>';
  h += '<div class="card"><div class="row between"><b>Τελευταίες 7 ημέρες</b><span>' + wkDays + (wkDays === 1 ? ' ημέρα' : ' ημέρες') + ' · ' + week.reduce((a, w) => a + w.min, 0) + ' λεπτά</span></div></div>';
  h += '<div class="card"><h2>Τελευταίες 14 ημέρες</h2>';
  for (let i = 0; i < 14; i++) {
    const k = addDays(todayKey(), -i), ws = S.workouts.filter(w => w.date === k), rest = (S.logs[k] || {}).rest;
    const txt = ws.length ? ws.map(w => esc(w.type) + ' ' + w.min + '΄').join(' + ') : (rest ? '<span class="muted">Χωρίς άσκηση</span>' : '<span class="muted">–</span>');
    h += '<div class="item row"><div class="grow"><div class="small muted" style="text-transform:capitalize">' + esc(i === 0 ? 'Σήμερα' : fmtLong(k)) + '</div><div>' + txt + '</div></div><button data-act="goto-day" data-k="' + k + '">Άνοιγμα</button></div>';
  }
  return h + '</div>';
}

function vAppt() {
  const ai = apptInfo(), a = S.appt || {}, prev = prevApptKey();
  if (!ui.repTo) ui.repTo = todayKey();
  if (!ui.repFrom && prev) ui.repFrom = prev;
  let h = '<h1>Ραντεβού</h1>';
  h += '<div class="card"><h2>Επόμενο ραντεβού</h2>';
  if (ai) {
    const al = alarmFor(S.appt.dt);
    h += '<div class="banner ' + (ai.days >= 0 && ai.days <= 1 ? 'warn' : 'info') + '"><b>' + esc(ai.when) + '</b><br>' + esc(ai.rel) + '<br>📍 ' + esc(OFFICE.address) + (a.note ? '<br>' + esc(a.note) : '') + '</div>' +
      '<button class="pri full" data-act="ics">📅 Προσθήκη στο ημερολόγιο</button>' +
      '<p class="muted small" style="margin:6px 0 0">Η υπενθύμιση θα είναι <b>' + (al.early ? 'στις 20:00 την προηγούμενη ημέρα' : 'στις 09:00 την ίδια ημέρα') + '</b>. Έλεγξε την ειδοποίηση στο ημερολόγιό σου, γιατί ορισμένα ημερολόγια (π.χ. Google Calendar) μπορεί να την αγνοήσουν ή να την αλλάξουν.</p>';
  }
  h += '<form data-form="appt"><label for="ad">Ημερομηνία και ώρα (ώρα Ελλάδας)</label><input type="datetime-local" id="ad" value="' + esc(a.dt || '') + '" required>' +
    '<label for="an">Σημείωση</label><input type="text" id="an" value="' + esc(a.note || '') + '" autocomplete="off">' +
    '<div class="row" style="margin-top:12px"><button class="pri grow" type="submit">Αποθήκευση</button>' + (ai ? '<button type="button" data-act="clear-appt">Διαγραφή</button>' : '') + '</div></form></div>';
  h += '<div class="card"><h2>Αναφορά για τον διαιτολόγο</h2><p class="muted small">Φτιάχνει την αναφορά «' + APP_NAME + ' — Progress Report» (PDF) με όσα κατέγραψες. Βλέπεις πρώτα προεπισκόπηση και εσύ αποφασίζεις αν και πώς θα τη στείλεις.</p>' +
    '<div class="row"><div class="grow"><label for="rf" style="margin-top:0">Από</label><input type="date" id="rf" data-in="repfrom" value="' + esc(ui.repFrom) + '"></div><div class="grow"><label for="rt" style="margin-top:0">Έως</label><input type="date" id="rt" data-in="repto" value="' + esc(ui.repTo) + '"></div></div>' +
    (prev ? '<p class="muted small" style="margin:6px 0 0">Προεπιλογή: από το προηγούμενο ραντεβού (' + esc(fmtFull(prev)) + ') έως σήμερα.</p>' : '<p class="muted small" style="margin:6px 0 0">Δεν υπάρχει καταγεγραμμένο προηγούμενο ραντεβού. Διάλεξε ημερομηνία έναρξης.</p>') +
    '<button class="pri full" style="margin-top:12px" data-act="open-report">Αποστολή στον διαιτολόγο μου</button></div>';
  h += '<div class="card"><h2>Τα στοιχεία μου</h2><label for="cn" style="margin-top:0">Όνομα (θα φαίνεται στην αναφορά)</label><input type="text" id="cn" data-in="setting" data-k="clientName" value="' + esc(S.settings.clientName) + '" autocomplete="name"></div>';
  h += '<div class="card"><h2>Αντίγραφο ασφαλείας</h2><p class="muted small">Τα δεδομένα σου αποθηκεύονται <b>μόνο σε αυτή τη συσκευή</b>. Αν χάσεις ή αλλάξεις κινητό, ή διαγράψεις τα δεδομένα του προγράμματος περιήγησης, χάνονται. Κάνε αντίγραφο κατά διαστήματα. Το PDF της αναφοράς δεν αντικαθιστά το αντίγραφο ασφαλείας.</p>' +
    '<div class="row wrap"><button class="grow" data-act="export">⬇ Αποθήκευση αντιγράφου</button><label class="btn grow">⬆ Επαναφορά<input class="hidden-input" type="file" accept="application/json,.json" data-change="import"></label></div>' +
    '<button class="link" data-act="wipe" style="margin-top:8px">Διαγραφή όλων των δεδομένων</button></div>';
  h += '<p class="muted small" style="text-align:center">Δεν γίνεται αποστολή δεδομένων πουθενά χωρίς δική σου ενέργεια. Η εφαρμογή δεν αντικαθιστά την ιατρική ή διατροφική συμβουλή.</p>';
  return h;
}

/* ---------- render ---------- */
function render(keepScroll) {
  const y = window.scrollY;
  const views = { today: vToday, plan: vPlan, water: vWater, body: vBody, move: vMove, appt: vAppt };
  let pre = '';
  if (!persistOK) pre += '<div class="banner warn">⚠️ Σε αυτό το περιβάλλον ο περιηγητής δεν επιτρέπει αποθήκευση. Τα στοιχεία θα χαθούν όταν κλείσεις τη σελίδα.</div>';
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!ui.installDismissed && !standalone && window.top === window.self && location.protocol.indexOf('http') === 0 && isIOS)
    pre += '<div class="banner info">📲 Για να τη χρησιμοποιείς σαν εφαρμογή και να μη χάνονται τα δεδομένα: πάτα <b>Κοινοποίηση</b> και μετά <b>«Προσθήκη στην αρχική οθόνη»</b>. <button class="link" data-act="dismiss-install">Κατάλαβα</button></div>';
  $('#app').innerHTML = headerHTML() + pre + views[ui.tab]();
  $('#nav').innerHTML = TABS.map(t => '<button data-act="tab" data-v="' + t[0] + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '><span class="ic">' + t[1] + '</span>' + t[2] + '</button>').join('');
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
}

/* ---------- εισαγωγή αρχείου προγράμματος από το γραφείο ---------- */
async function importPackage(o) {
  const str = (v, n = 2000) => String(v == null ? '' : v).slice(0, n);
  const num = v => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return isFinite(x) ? x : null; };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const pkgId = str(o.id, 80);
  if (!pkgId) return toast('Το αρχείο δεν είναι έγκυρο');
  S.pkgs = S.pkgs || [];
  if (S.pkgs.includes(pkgId)) return toast('Αυτό το αρχείο έχει ήδη εισαχθεί');
  if (S.plan && o.plan && !await confirmBox('Θα αντικατασταθεί το τρέχον πρόγραμμα με το νέο. Οι καταγραφές σου παραμένουν. Συνέχεια;', 'Εισαγωγή')) return;
  let plan = null;
  if (o.plan && Array.isArray(o.plan.meals) && Array.isArray(o.plan.days)) {
    const norm = s => String(s).trim().toLowerCase();
    const oldByName = {}; (S.plan ? S.plan.meals : []).forEach(m => { oldByName[norm(m.name)] = m.id; });
    const meals = o.plan.meals.slice(0, 12).map(m => ({ id: oldByName[norm(str(m.name, 80))] || str(m.id, 60) || uid(), name: str(m.name, 80) }));
    const idMapM = {}; o.plan.meals.slice(0, 12).forEach((m, i) => { idMapM[str(m.id, 60)] = meals[i].id; });
    const days = o.plan.days.slice(0, 31).map(d => { const cells = {}; Object.entries(d.cells || {}).forEach(([k, v]) => { if (idMapM[k]) cells[idMapM[k]] = str(v, 1500); }); return { label: str(d.label, 60), cells }; });
    if (meals.length && days.length) plan = { id: pkgId, issued: isDate(str(o.issued, 10)) ? o.issued : '', meals, days };
  }
  const fmap = {};
  for (const [fid, f] of Object.entries(o.files || {})) {
    if (!f || typeof f.data !== 'string' || f.data.indexOf('data:') !== 0) continue;
    try { const blob = await (await fetch(f.data)).blob(); const nid = uid(); await idb.put(nid, blob); fmap[fid] = { id: nid, name: str(f.name, 200) || 'αρχείο', type: str(f.type || blob.type, 100), size: blob.size }; } catch (e) { /* αγνόησε */ }
  }
  if (plan) {
    for (const f of S.files.filter(x => x.kind === 'diet' && x.src === 'office')) await idb.del(f.id);
    S.files = S.files.filter(x => !(x.kind === 'diet' && x.src === 'office'));
    S.plan = plan;
    const df = fmap[str(o.dietFile, 60)]; if (df) S.files.push({ ...df, kind: 'diet', added: todayKey(), src: 'office' });
  }
  if (o.body && isDate(str(o.body.date, 10))) {
    const b = o.body, bf = fmap[str(b.fileId, 60)];
    if (bf) S.files.push({ ...bf, kind: 'body', added: todayKey(), src: 'office' });
    S.body.push({ id: uid(), date: b.date, weight: num(b.weight), fat: num(b.fat), muscle: num(b.muscle), water: num(b.water), visceral: num(b.visceral), note: str(b.note, 300), fileId: bf ? bf.id : null, src: 'office', pkg: pkgId });
  }
  if (o.appt && APPT_RE.test(str(o.appt.dt, 16))) { rememberAppt(o.appt.dt); S.appt = { dt: o.appt.dt, place: '', note: str(o.appt.note, 300) }; }
  if (!S.settings.clientName && o.client) S.settings.clientName = str(o.client, 120);
  S.pkgs.push(pkgId); save(); askPersist();
  const parts = []; if (plan) parts.push('πρόγραμμα'); if (o.body) parts.push('μέτρηση σώματος'); if (o.appt) parts.push('ραντεβού');
  toast('Εισήχθησαν: ' + (parts.join(', ') || 'τίποτα')); render();
}

/* ---------- ενέργειες ---------- */
function ensureLog(k) { return S.logs[k] || (S.logs[k] = { m: {}, note: '' }); }
const A = {
  tab(el) { ui.tab = el.dataset.v; render(); },
  'day-prev'() { ui.day = addDays(ui.day, -1); render(); },
  'day-next'() { if (ui.day < todayKey()) { ui.day = addDays(ui.day, 1); render(); } },
  'day-today'() { ui.day = todayKey(); render(); },
  'goto-day'(el) { ui.day = el.dataset.k; ui.tab = 'today'; render(); },
  'goto-today'() { ui.day = todayKey(); ui.tab = 'today'; render(); },
  'plan-day'(el) {
    const v = parseInt(el.dataset.v, 10), l = ensureLog(ui.day);
    if (l.pd === v) delete l.pd; else l.pd = v;
    save(); askPersist(); render(true);
  },
  legend() {
    openModal('<h2>Επιλογές γεύματος και βαθμοί</h2><table class="lg">' +
      ST_ORDER.map(s => '<tr><td><b>' + ST[s].ic + ' ' + esc(ST[s].short) + '</b></td><td>' + esc(ST[s].full) + '</td><td class="num">' + ST[s].pts + '%</td></tr>').join('') +
      '<tr><td><b>Χωρίς καταγραφή</b></td><td>Δεν έχεις επιλέξει τίποτα (δεν μετράει στο σκορ και δεν σημαίνει ότι παρέλειψες το γεύμα)</td><td class="num">–</td></tr></table>' +
      '<p class="muted small" style="margin-top:10px"><b>Σκορ εφαρμογής διαιτολογίου</b>: μέσος όρος των βαθμών των γευμάτων που καταγράφηκαν.<br><b>Πληρότητα καταγραφής</b>: πόσα από τα προγραμματισμένα γεύματα καταγράφηκαν.<br>Ισοδύναμη αντικατάσταση είναι αυτή που προβλέπουν οι οδηγίες ισοδυνάμων του διαιτολόγου σου.</p><p class="muted small">' + esc(SCORE_NOTE) + '</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
  },
  'show-plan'() {
    if (!S.plan) return;
    let h = '<h2>Πρόγραμμα</h2>';
    S.plan.days.forEach((d, i) => { h += '<h3>' + (i + 1) + 'η ημέρα</h3>'; S.plan.meals.forEach(m => { if (d.cells[m.id]) h += '<p style="margin:0 0 6px"><b>' + esc(m.name) + '</b><br><span class="plan">' + esc(d.cells[m.id]) + '</span></p>'; }); });
    openModal(h + '<button class="full" style="margin-top:12px" data-act="close-modal">Κλείσιμο</button>');
  },
  'add-workout'() {
    if (!ui.wType) return toast('Επίλεξε είδος άσκησης');
    const min = parseInt($('#wm').value, 10); if (!(min > 0)) return toast('Γράψε τη διάρκεια σε λεπτά');
    let type = ui.wType; if (type === 'Άλλο') type = ($('#wo').value || '').trim() || 'Άλλο';
    S.workouts.push({ id: uid(), date: ui.day, type, min, rpe: null, note: '' });
    const l = ensureLog(ui.day); l.rest = false;
    ui.wType = ''; save(); askPersist(); toast('Η άσκηση αποθηκεύτηκε'); render(true);
  },
  rest() {
    const l = ensureLog(ui.day);
    if (!l.rest && S.workouts.some(w => w.date === ui.day)) return toast('Έχεις ήδη καταγράψει άσκηση για αυτή την ημέρα');
    l.rest = !l.rest; save(); render(true);
  },
  water(el) {
    const l = ensureLog(ui.day), d = parseInt(el.dataset.d, 10);
    const v = Math.max(0, (l.water || 0) + d * GLASS_ML);
    if (v) l.water = v; else delete l.water;
    save(); askPersist(); render(true);
  },
  meal(el) {
    const l = ensureLog(ui.day), id = el.dataset.meal, v = el.dataset.v, cur = l.m[id] || {};
    const txt = cur.t || '';
    if (cur.s === v) { if (txt) l.m[id] = { s: '', t: txt, n: mealName(id) }; else delete l.m[id]; } // ξαναπάτημα = χωρίς καταγραφή
    else l.m[id] = { s: v, t: txt, n: mealName(id) };
    save(); askPersist(); render(true);
  },
  'add-slot'() { S.settings.meals.push({ id: uid(), name: 'Νέο γεύμα', plan: '' }); save(); render(true); },
  async 'del-slot'(el) {
    if (!await confirmBox('Να διαγραφεί αυτό το γεύμα από τη λίστα; Οι παλιές καταγραφές διατηρούνται στο ιστορικό.', 'Διαγραφή')) return;
    S.settings.meals = S.settings.meals.filter(m => m.id !== el.dataset.meal); save(); render(true);
  },
  async 'open-file'(el) {
    const meta = S.files.find(f => f.id === el.dataset.id), blob = await idb.get(el.dataset.id);
    if (!meta || !blob) return openModal('<p>Το αρχείο δεν βρέθηκε σε αυτή τη συσκευή.</p><button class="full" data-act="close-modal">Κλείσιμο</button>');
    const url = URL.createObjectURL(blob);
    openModal('<h2 style="overflow-wrap:anywhere">' + esc(meta.name) + '</h2>' + (meta.type.startsWith('image/') ? '<img data-blob="1" src="' + url + '" alt="' + esc(meta.name) + '">' : '<p class="muted">Τα PDF ανοίγουν σε νέα καρτέλα.</p>') +
      '<div class="row wrap" style="margin-top:12px"><a class="btn pri grow" href="' + url + '" target="_blank" rel="noopener">Άνοιγμα</a><a class="btn grow" href="' + url + '" download="' + esc(meta.name) + '">Λήψη</a><button class="grow" data-act="close-modal">Κλείσιμο</button></div>');
  },
  async 'del-file'(el) {
    if (!await confirmBox('Να διαγραφεί το αρχείο από αυτή τη συσκευή;', 'Διαγραφή')) return;
    const id = el.dataset.id; S.files = S.files.filter(f => f.id !== id); S.body.forEach(b => { if (b.fileId === id) b.fileId = null; });
    await idb.del(id); save(); render(true);
  },
  async 'del-body'(el) {
    if (!await confirmBox('Να διαγραφεί αυτή η μέτρηση (και το αρχείο της, αν υπάρχει);', 'Διαγραφή')) return;
    const b = S.body.find(x => x.id === el.dataset.id);
    if (b && b.fileId) { S.files = S.files.filter(f => f.id !== b.fileId); await idb.del(b.fileId); }
    S.body = S.body.filter(x => x.id !== el.dataset.id); save(); render(true);
  },
  async 'del-workout'(el) {
    if (!await confirmBox('Να διαγραφεί αυτή η καταγραφή άσκησης;', 'Διαγραφή')) return;
    S.workouts = S.workouts.filter(w => w.id !== el.dataset.id); save(); render(true);
  },
  wtype(el) {
    ui.wType = ui.wType === el.dataset.v ? '' : el.dataset.v;
    document.querySelectorAll('#wchips .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === ui.wType)));
    const w = $('#wo-wrap'); if (w) w.hidden = ui.wType !== 'Άλλο';
  },
  'clear-appt'() { S.appt = null; save(); render(true); },
  ics() {
    const ai = apptInfo(); if (!ai) return;
    const al = alarmFor(S.appt.dt);
    download('Ραντεβού-με-Διαιτολόγο.ics', makeICS(S.appt.dt), 'text/calendar;charset=utf-8');
    if (al.utcMs < Date.now()) toast('Η ώρα υπενθύμισης (' + al.local + ') έχει ήδη περάσει. Όρισε χειροκίνητα μια υπενθύμιση στο ημερολόγιό σου.');
    else toast('Άνοιξε το αρχείο για να μπει στο ημερολόγιο. Έλεγξε την ειδοποίηση στο ημερολόγιό σου.');
  },
  'open-report'() { openReport(); },
  async export() {
    const files = {};
    for (const f of S.files) {
      const b = await idb.get(f.id); if (!b) continue;
      files[f.id] = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); });
    }
    download('αντιγραφο-selfMIC-' + todayKey() + '.json', JSON.stringify({ app: 'programma-mou', v: STATE_VERSION, state: S, files }), 'application/json');
    toast('Ξεκίνησε η αποθήκευση του αντιγράφου. Έλεγξε τα Αρχεία/Λήψεις της συσκευής.');
  },
  async wipe() {
    if (!await confirmBox('Θα διαγραφούν ΟΛΑ τα δεδομένα και τα αρχεία από αυτή τη συσκευή. Η ενέργεια δεν αναιρείται. Συνέχεια;', 'Διαγραφή όλων')) return;
    S = defaults(); await idb.clear(); save(); ui.repFrom = ''; ui.tab = 'today'; render();
  },
  'dismiss-install'() { ui.installDismissed = true; render(true); },
  'close-modal'(el, ev) { if (ev.target === el || el.tagName === 'BUTTON') closeModal(); }
};
const INPUT = {
  mealcomment(el) {
    const l = ensureLog(ui.day), id = el.dataset.meal, e = l.m[id];
    if (e) { e.t = el.value; if (!e.s && !e.t) delete l.m[id]; } else if (el.value) l.m[id] = { s: '', t: el.value, n: mealName(id) };
    save();
  },
  daynote(el) { const l = ensureLog(ui.day); l.note = el.value; save(); },
  mealname(el) { const m = S.settings.meals.find(x => x.id === el.dataset.meal); if (m) { m.name = el.value; save(); } },
  mealplan(el) { const m = S.settings.meals.find(x => x.id === el.dataset.meal); if (m) { m.plan = el.value; save(); } },
  setting(el) { S.settings[el.dataset.k] = el.value; save(); },
  repfrom(el) { ui.repFrom = el.value; },
  repto(el) { ui.repTo = el.value; }
};
const CHANGE = {
  async 'add-file'(el) {
    const kind = el.dataset.kind; let n = 0;
    for (const file of el.files) {
      if (file.size > 25 * 1024 * 1024) { toast('Το «' + file.name + '» είναι πολύ μεγάλο (πάνω από 25 MB)'); continue; }
      const id = uid(); await idb.put(id, file);
      S.files.push({ id, kind, name: file.name, type: file.type || 'application/octet-stream', size: file.size, added: todayKey() }); n++;
    }
    el.value = ''; if (n) { save(); askPersist(); toast(n === 1 ? 'Το αρχείο προστέθηκε' : n + ' αρχεία προστέθηκαν'); render(true); }
  },
  async 'import-pkg'(el) {
    const file = el.files[0]; el.value = ''; if (!file) return;
    let o; try { o = JSON.parse(await file.text()); } catch (e) { return toast('Το αρχείο δεν είναι έγκυρο'); }
    if (o && o.app === 'programma-mou') return toast('Αυτό είναι αντίγραφο ασφαλείας. Η επαναφορά γίνεται από την καρτέλα «Ραντεβού».');
    if (!o || o.app !== 'programma-mou-package' || o.v !== 1) return toast('Το αρχείο δεν είναι πρόγραμμα από το γραφείο');
    await importPackage(o);
  },
  async import(el) {
    const file = el.files[0]; el.value = ''; if (!file) return;
    let o; try { o = JSON.parse(await file.text()); } catch (e) { return toast('Το αρχείο δεν είναι έγκυρο αντίγραφο'); }
    if (o && o.app === 'programma-mou-package') return toast('Αυτό είναι πρόγραμμα από το γραφείο. Εισήγαγέ το από την καρτέλα «Πρόγραμμα».');
    if (!o || o.app !== 'programma-mou' || !o.state) return toast('Το αρχείο δεν είναι αντίγραφο αυτής της εφαρμογής');
    if (!await confirmBox('Η επαναφορά θα αντικαταστήσει όσα υπάρχουν τώρα σε αυτή τη συσκευή. Συνέχεια;', 'Επαναφορά')) return;
    await idb.clear();
    S = migrate({ ...o.state, v: o.state.v || 1 });
    for (const [id, data] of Object.entries(o.files || {})) { try { await idb.put(id, await (await fetch(data)).blob()); } catch (e) {} }
    save(); ui.repFrom = ''; toast('Έγινε επαναφορά'); render();
  }
};
const FORM = {
  appt() {
    const dt = $('#ad').value; if (!APPT_RE.test(dt)) return;
    if (S.appt && S.appt.dt !== dt) rememberAppt(dt);
    S.appt = { dt, place: '', note: $('#an').value.trim() }; save(); toast('Το ραντεβού αποθηκεύτηκε'); render(true);
  }
};

/* ---------- δέσιμο γεγονότων ---------- */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
  if (ev.target.closest('[data-stop]') && el.dataset.act === 'close-modal' && el.classList.contains('modal-bg')) return;
  const fn = A[el.dataset.act]; if (fn) fn(el, ev);
});
document.addEventListener('input', ev => { const el = ev.target.closest('[data-in]'); if (el && INPUT[el.dataset.in]) INPUT[el.dataset.in](el); });
document.addEventListener('change', ev => { const el = ev.target.closest('[data-change]'); if (el && CHANGE[el.dataset.change]) CHANGE[el.dataset.change](el); });
document.addEventListener('submit', ev => { const f = ev.target.closest('[data-form]'); if (!f) return; ev.preventDefault(); FORM[f.dataset.form](f); });

/* ---------- εκκίνηση ---------- */
(async function init() {
  persistOK = probeStorage();
  await idb.open();
  save(); // αποθηκεύει τη μετάβαση των δεδομένων στο νέο μοντέλο
  render();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0 && window.top === window.self) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let lastDay = todayKey();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && todayKey() !== lastDay) { if (ui.day === lastDay) ui.day = todayKey(); lastDay = todayKey(); render(true); }
  });
})();
