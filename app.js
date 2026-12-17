'use strict';
/* Τα στοιχεία επικοινωνίας του γραφείου (όνομα, email, τηλέφωνο, Viber) ορίζονται από τον διαιτολόγο
   στο αρχείο office-config.js και δεν περιέχονται σε αυτόν τον κώδικα. */
const OFFICE = Object.assign({ name: '', email: '', phone: '', viber: '', address: 'Περιάνδρου 1, Κόρινθος' }, window.OFFICE_CONFIG || {});
const APP_NAME = 'selfMIC Method';

/* ---------- βοηθητικά ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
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
const STATE_VERSION = 3;
const defaults = () => ({
  v: STATE_VERSION,
  firstUse: todayKey(),
  settings: {
    clientName: '', officeName: OFFICE.name, officeEmail: OFFICE.email, officePhone: OFFICE.phone,
    meals: ['Πρωινό', 'Δεκατιανό', 'Μεσημεριανό', 'Απογευματινό', 'Βραδινό'].map(n => ({ id: uid(), name: n, plan: '' })),
    lastSent: '', lastBackup: '', privacyAck: ''
  },
  appt: null,            // {dt:'YYYY-MM-DDTHH:MM', place:'', note:''}  (ώρα Ελλάδας)
  apptPast: [],          // ημερομηνίες προηγούμενων ραντεβού 'YYYY-MM-DD'
  logs: {},              // 'YYYY-MM-DD': { m:{[mealId]:{s,t,n}}, note, pd, rest, water }
  workouts: [],          // {id,date,type,min,rpe,note}
  body: [],              // {id,date,weight,fat,muscle,water,visceral,note,fileId,src?,pkg?}
  plan: null,            // το τρέχον πρόγραμμα (το πιο πρόσφατο από το plans)
  plans: [],             // ΟΛΕΣ οι εκδόσεις διαιτολογίου {id,issued,start,meals,days,instr}: το ιστορικό δεν αντικαθίσταται
  reports: [],           // ιστορικό αναφορών PDF {id,rid,created,start,end,size}
  nextNote: null,        // {text,updated}: «τι θέλω να συζητήσω στο επόμενο ραντεβού»
  noteHistory: [],       // σημειώσεις προηγούμενων συνεδριών {for,text,updated}
  pkgs: [],              // ids αρχείων γραφείου που έχουν εισαχθεί
  files: []              // {id,kind,name,type,size,added,src?}
});
/* Μετάβαση παλιών δεδομένων στο νέο μοντέλο (χωρίς απώλεια καταγραφών) */
function migrateW() { (S.workouts || []).forEach(w => { if (w.type === 'Βάρη / ενδυνάμωση') w.type = 'Ενδυνάμωση'; }); }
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
  ['apptPast', 'plans', 'reports', 'noteHistory', 'pkgs', 'files', 'workouts', 'body'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  if (!s.logs || typeof s.logs !== 'object' || Array.isArray(s.logs)) s.logs = {};
  if (s.plan && !s.plans.some(p => p && p.id === s.plan.id)) s.plans.push({ ...s.plan, start: s.plan.start || s.plan.issued || '', instr: s.plan.instr || '' });
  s.plans = s.plans.filter(p => p && Array.isArray(p.meals) && Array.isArray(p.days));
  s.plan = planListOf(s.plans).slice(-1)[0] || null;
  return s;
}
const planListOf = arr => arr.map((p, i) => [p, i]).sort((a, b) => (a[0].start || a[0].issued || '0000').localeCompare(b[0].start || b[0].issued || '0000') || a[1] - b[1]).map(x => x[0]);
let persistOK = true;
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { /* αγνόησε */ }
  return defaults();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); persistOK = true; } catch (e) { persistOK = false; } return persistOK; }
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
    return new Promise(res => { // true = αποθηκεύτηκε στη μόνιμη βάση της συσκευής
      if (!this.db) return res(false);
      try { const t = this.db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, id); t.oncomplete = () => res(true); t.onerror = () => res(false); t.onabort = () => res(false); } catch (e) { res(false); }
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
let S = load(); migrateW();
const ui = { tab: 'today', day: todayKey(), wTypes: [], repFrom: '', repTo: '', installDismissed: false, calMode: 'week', calAnchor: null, statRange: 14 };
const TABS = [
  ['today', '🍽️', 'Σήμερα'], ['plan', '📋', 'Πρόγραμμα'], ['water', '💧', 'Ενυδάτωση'],
  ['body', '⚖️', 'Σώμα'], ['move', '🏃', 'Άσκηση'], ['appt', '📅', 'Ραντεβού']
];
const WTYPES = ['Περπάτημα', 'Τρέξιμο', 'Ποδήλατο', 'Ενδυνάμωση', 'Κολύμβηση', 'Pilates / Yoga', 'Άλλο'];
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
const allMeals = () => S.plans.flatMap(p => p.meals).concat(S.settings.meals);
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
function gcalURL(dt) { // πρότυπο συμβάντος Google Calendar (ανοίγει στον λογαριασμό του χρήστη· δεν στέλνει τίποτα αυτόματα)
  const m = APPT_RE.exec(dt); if (!m) return '';
  const [y, mo, d, h, mi] = m.slice(1).map(Number), f = x => x.getUTCFullYear() + pad(x.getUTCMonth() + 1) + pad(x.getUTCDate()) + 'T' + pad(x.getUTCHours()) + pad(x.getUTCMinutes()) + '00';
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Ραντεβού με Διαιτολόγο') + '&dates=' + f(new Date(Date.UTC(y, mo - 1, d, h, mi))) + '/' + f(new Date(Date.UTC(y, mo - 1, d, h, mi + 45))) +
    '&ctz=Europe%2FAthens&location=' + encodeURIComponent(OFFICE.address) + '&details=' + encodeURIComponent('Ραντεβού με Διαιτολόγο' + (OFFICE.name ? ' – ' + OFFICE.name : '') + (OFFICE.phone ? '\nΤηλ.: ' + OFFICE.phone : ''));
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
  if (S.nextNote && String(S.nextNote.text || '').trim()) { S.noteHistory.push({ for: ai.key, text: S.nextNote.text, updated: S.nextNote.updated || '' }); S.nextNote = null; } // οι σημειώσεις προηγούμενων συνεδριών διατηρούνται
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
/* Ποια έκδοση διαιτολογίου ισχύει για την ημερολογιακή ημέρα k: αυτή με την οποία καταγράφηκε (l.plan), αλλιώς η πιο πρόσφατη
   που ξεκινά έως εκείνη την ημέρα. Έτσι ένα νέο πρόγραμμα δεν αλλάζει τις παλιές καταγραφές. */
function planFor(k) {
  if (!S.plans.length) return null;
  const l = S.logs[k];
  if (l && l.plan) { const p = S.plans.find(x => x.id === l.plan); if (p) return p; }
  const arr = planListOf(S.plans); let pick = null;
  arr.forEach(p => { if ((p.start || p.issued || '0000') <= k) pick = p; });
  if (!pick) pick = arr[0];
  if (l && !l.plan && l.m) { // παλιές καταγραφές με χειροκίνητα γεύματα, πριν υπάρξει πρόγραμμα
    const ids = Object.keys(l.m);
    if (ids.length && !ids.some(id => pick.meals.some(m => m.id === id)) && ids.some(id => S.settings.meals.some(m => m.id === id))) return null;
  }
  return pick;
}
const dayPd = k => { const l = S.logs[k]; if (!l || typeof l.pd !== 'number' || l.pd < 0) return null; const p = planFor(k); return p && l.pd >= p.days.length ? null : l.pd; };
/* Τα γεύματα που προβλέπονται για την ημερολογιακή ημέρα k (με το κείμενο της ημέρας διαιτολογίου, αν έχει επιλεγεί) */
function dayMeals(k) {
  const P = planFor(k);
  if (!P) return S.settings.meals.map(m => ({ id: m.id, name: m.name, plan: m.plan || '' }));
  const pd = dayPd(k), day = pd != null ? P.days[pd] : null;
  const all = P.meals.map(m => ({ id: m.id, name: m.name, plan: day ? (day.cells[m.id] || '') : '' }));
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
  const P = planFor(k), N = P ? P.days.length : (S.settings.planDays || 7), cur = dayPd(k);
  // πόσες φορές ακολουθήθηκε κάθε ημέρα από το τελευταίο ραντεβού (οι επαναλήψεις επιτρέπονται)
  const from = cycleStart() || (P && P.start) || S.firstUse, cnt = Array(N).fill(0);
  Object.entries(S.logs).forEach(([d, l]) => { if (d >= from && d <= todayKey() && l && l.pd != null && l.pd < N && (!P || planFor(d) === P)) cnt[l.pd]++; });
  let h = '<div class="card"><div class="small muted" style="margin-bottom:6px">Ακολουθώ την:</div><div class="days7" style="grid-template-columns:repeat(' + Math.min(N, 7) + ',1fr)" role="group" aria-label="Ημέρα διαιτολογίου">';
  for (let i = 0; i < N; i++) h += '<button class="chip dchip" data-act="plan-day" data-v="' + i + '" aria-pressed="' + (cur === i) + '" aria-label="' + (i + 1) + 'η ημέρα, ' + cnt[i] + ' φορές">' + (i + 1) + 'η' + (cnt[i] ? '<small>×' + cnt[i] + '</small>' : '') + '</button>';
  const notes = P ? P.days.map((d, i) => d.note ? (i + 1) + 'η ' + d.note : '').filter(Boolean) : [];
  if (notes.length) h += '</div><div class="small" style="margin-top:6px">📝 Από τον διαιτολόγο: ' + esc(notes.join(' · ')) + '</div><div>';
  return h + '</div><div class="small muted" style="margin-top:6px">×N = πόσες φορές ακολούθησες την ημέρα από το τελευταίο ραντεβού. Μπορείς να επαναλάβεις όποια ημέρα θέλεις.</div></div>';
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
function wMinsHTML() {
  return ui.wTypes.map((t, i) => '<div class="item"><b>' + esc(t) + '</b>' + (t === 'Άλλο' ? '<input type="text" id="wo" placeholder="Ποια άσκηση;" autocomplete="off" style="margin-top:6px">' : '') +
    '<div class="row" style="margin-top:6px"><input type="number" class="grow wmin" data-i="' + i + '" min="1" max="600" inputmode="numeric" placeholder="Διάρκεια" aria-label="Διάρκεια ' + esc(t) + ' σε λεπτά"><span class="muted">λεπτά</span></div></div>').join('');
}
function exerciseCard(k) {
  const l = S.logs[k] || {}, ws = S.workouts.filter(w => w.date === k);
  let h = '<div class="card"><h2>Άσκηση της ημέρας</h2>';
  ws.forEach(w => h += '<div class="item row"><div class="grow"><b>' + esc(w.type) + '</b> · ' + w.min + ' λεπτά' + (w.rpe != null ? ' · ένταση ' + w.rpe + '/10' : '') + '</div><button data-act="del-workout" data-id="' + w.id + '" aria-label="Διαγραφή">🗑</button></div>');
  if (l.rest) h += '<div class="banner info" style="margin:0 0 8px">Σημείωσες ότι σήμερα δεν έκανες άσκηση.</div>';
  else if (!ws.length) h += '<p class="muted small">Δεν έχει καταγραφεί άσκηση για αυτή την ημέρα.</p>';
  h += '<label style="margin-top:6px">Είδος άσκησης (μπορείς να διαλέξεις περισσότερα από ένα)</label><div class="chips" id="wchips">' + WTYPES.map(t => '<button type="button" class="chip" data-act="wtype" data-v="' + esc(t) + '" aria-pressed="' + ui.wTypes.includes(t) + '">' + esc(t) + '</button>').join('') + '</div>' +
    '<div id="wmins">' + wMinsHTML() + '</div>' +
    '<button class="pri full" style="margin-top:8px" data-act="add-workout">Προσθήκη άσκησης</button>' +
    '<button class="full" style="margin-top:10px" data-act="rest" aria-pressed="' + !!l.rest + '">' + (l.rest ? '✓ Δεν έκανα άσκηση (πάτα για αναίρεση)' : 'Δεν έκανα άσκηση σήμερα') + '</button></div>';
  return h;
}
function vToday() {
  const k = ui.day, isToday = k === todayKey(), log = S.logs[k] || { m: {}, note: '' };
  const meals = dayMeals(k), pd = dayPd(k), ai = apptInfo();
  let h = '';
  if (ai && ai.days === 0) h += '<div class="card hl"><b>📅 Σήμερα έχεις ραντεβού' + (ai.d >= new Date() ? ' στις ' + esc(ai.time) : '') + '.</b><p class="muted" style="margin:4px 0 10px">Στείλε στον διαιτολόγο σου την αναφορά με όσα κατέγραψες.</p><button class="pri full" data-act="open-report">Αποστολή στον διαιτολόγο μου</button></div>';
  else if (ai && ai.days === 1) h += '<div class="card hl"><b>📅 ' + esc(ai.rel) + ' έχεις ραντεβού.</b><p class="muted" style="margin:4px 0 10px">Συμπλήρωσε ό,τι λείπει από τις ημέρες που πέρασαν και ετοίμασε την αναφορά, ώστε αύριο να τη στείλεις με ένα πάτημα.</p><button class="full" data-act="open-report">Προεπισκόπηση αναφοράς</button></div>';
  else if (ai && ai.days > 1) h += '<div class="banner info">📅 Επόμενο ραντεβού: <b>' + esc(ai.when) + '</b> (' + esc(ai.rel.toLowerCase()) + ')</div>';
  if (isToday) h += todayNudges();
  h += dayPickCard(k);
  h += '<div class="daynav"><button data-act="day-prev" aria-label="Προηγούμενη ημέρα">‹</button><div class="t"><div class="tt">' +
    (pd != null ? esc((isToday ? 'Σήμερα ακολουθείς: ' : 'Ακολούθησες: ') + (pd + 1) + 'η ημέρα') : esc('Διάλεξε ποια ημέρα του διαιτολογίου κάνεις ' + (isToday ? 'σήμερα' : 'εκείνη την ημέρα'))) +
    '</div><div class="dd">' + esc(fmtLong(k)) + '</div></div><button data-act="day-next" aria-label="Επόμενη ημέρα"' + (isToday ? ' disabled' : '') + '>›</button></div>';
  if (!isToday) h += '<p style="text-align:center"><button class="link" data-act="day-today">Μετάβαση στο σήμερα</button></p>';
  if (!meals.length) h += '<div class="card"><p>Δεν έχεις ορίσει γεύματα. Πήγαινε στο «Πρόγραμμα».</p></div>';
  else {
    const empty = meals.filter(m => !(log.m && log.m[m.id] && log.m[m.id].s)).length;
    if (empty && k <= todayKey()) h += '<button class="full allok" data-act="all-ok">✓ Όλα όπως το πρόγραμμα <span class="muted small">(' + empty + (empty === 1 ? ' γεύμα χωρίς καταγραφή' : ' γεύματα χωρίς καταγραφή') + ')</span></button>';
  }
  meals.forEach(m => {
    const e = (log.m && log.m[m.id]) || {};
    h += '<div class="card" data-meal-card="' + m.id + '"><div class="row between"><div class="meal-name">' + esc(m.name) + '</div><button class="ibtn" data-act="legend" aria-label="Επεξήγηση επιλογών">i</button></div>' + (m.plan ? '<div class="plan">' + esc(m.plan) + '</div>' : '') +
      '<div class="seg5" role="group" aria-label="' + esc(m.name) + '">' +
      ST_ORDER.map(s => '<button class="' + ST[s].cls + '" data-act="meal" data-meal="' + m.id + '" data-v="' + s + '" aria-pressed="' + (e.s === s) + '" title="' + esc(ST[s].full) + '"><span class="ic">' + ST[s].ic + '</span><span class="lb">' + esc(ST[s].short) + '</span></button>').join('') + '</div>' +
      '<input type="text" class="mcomment" id="t-' + m.id + '" data-in="mealcomment" data-meal="' + m.id + '" value="' + esc(e.t || '') + '" placeholder="Σχόλιο (προαιρετικά)" aria-label="Σχόλιο για ' + esc(m.name) + '" autocomplete="off"></div>';
  });
  h += scoreCard(k);
  const ml = log.water || 0;
  h += '<div class="card row between"><div><b>💧 Νερό</b><div class="muted small">' + nf(ml, 0) + ' ml · ' + nf(ml / GLASS_ML, 1) + ' ποτήρια</div></div><div class="row"><button data-act="water" data-d="-1" aria-label="Αφαίρεση ενός ποτηριού"' + (ml <= 0 ? ' disabled' : '') + '>−</button><button class="pri" data-act="water" data-d="1">＋ ποτήρι</button></div></div>';
  h += exerciseCard(k);
  h += '<div class="card"><label for="dnote" style="margin-top:0">Σημείωση ημέρας (προαιρετικά)</label><textarea id="dnote" data-in="daynote" placeholder="π.χ. δύσκολη μέρα, έξοδος το βράδυ, πείνα το απόγευμα…">' + esc(log.note || '') + '</textarea></div>';
  h += '<details class="card fold" data-dt="cal"' + (ui.calOpen ? ' open' : '') + '><summary><b>Εβδομαδιαία εικόνα και ημερολόγιο</b></summary>' + calendarCard(k) + '</details>';
  return h;
}
const hasRec = d => { const l = S.logs[d]; return !!(l && l.m && Object.values(l.m).some(e => e && e.s)); };
function todayNudges() {
  const t = todayKey(), y = addDays(t, -1); let h = '';
  // υπενθύμιση αντιγράφου ασφαλείας (κάθε 14 ημέρες, αν υπάρχουν δεδομένα)
  const lb = S.settings.lastBackup, since = lb || S.firstUse, gap = Math.round((parseKey(t) - parseKey(since)) / 86400000);
  if (gap >= 14 && !(S.settings.bkSnooze && S.settings.bkSnooze > t) && Object.keys(S.logs).length >= 3)
    h += '<div class="banner warn">💾 ' + (lb ? 'Το τελευταίο αντίγραφο ασφαλείας ήταν πριν από ' + gap + ' ημέρες.' : 'Δεν έχεις κάνει ακόμη αντίγραφο ασφαλείας.') + ' Αν χαθεί ή αλλάξει η συσκευή, οι καταγραφές σου χάνονται.<div class="row" style="margin-top:6px"><button class="pri" data-act="goto-backup">Αντίγραφο τώρα</button><button data-act="bk-snooze">Αργότερα</button></div></div>';
  // η χθεσινή ημέρα δεν έχει καταγραφή
  if (y >= S.firstUse && dayMeals(y).length && !hasRec(y))
    h += '<div class="banner info">📝 Η χθεσινή ημέρα δεν έχει καταγραφή. <button class="link" data-act="goto-day" data-k="' + y + '">Συμπλήρωσέ τη τώρα</button></div>';
  // συνέπεια καταγραφής τις τελευταίες 7 ημέρες (χωρίς σήμερα)
  const days = []; for (let i = 1; i <= 7; i++) { const d = addDays(t, -i); if (d >= S.firstUse) days.push(d); }
  if (days.length >= 3) {
    const n = days.filter(hasRec).length;
    h += '<div class="banner ' + (n === days.length ? 'info' : 'soft') + '">' + (n === days.length ? '👏 Κατέγραψες και τις ' + n + ' τελευταίες ημέρες. Η συνεπής καταγραφή κάνει την αναφορά σου πιο αξιόπιστη.' : '📊 Κατέγραψες ' + n + ' από τις ' + days.length + ' τελευταίες ημέρες. Ακόμη και μια σύντομη καταγραφή βοηθά τον διαιτολόγο σου να δει την πραγματική εικόνα.') + '</div>';
  }
  return h;
}

function vPlan() {
  const files = S.files.filter(f => f.kind === 'diet');
  const today = todayKey(), pd = dayPd(today), TP = planFor(today);
  let h = '<h1>Πρόγραμμα</h1>';
  const mine = files.find(f => f.src !== 'office'), office = files.filter(f => f.src === 'office');
  h += '<div class="card"><h2>Το διαιτολόγιό μου</h2>';
  if (mine) {
    h += '<div class="item"><div style="overflow-wrap:anywhere">' + fileIcon(mine) + esc(mine.name) + '</div><div class="muted small">Επισυνάφθηκε ' + esc(fmtDMY(mine.added)) + (mine.plan && S.plans.some(p => p.id === mine.plan) ? ' · τα γεύματα διαβάστηκαν αυτόματα' : '') + '</div></div>' +
      '<div class="pvtap" data-act="open-file" data-id="' + mine.id + '" role="button" aria-label="Μεγέθυνση διαιτολογίου">' + pvBox(mine.id) + '<span class="pvzoom">🔍 Πάτα για μεγέθυνση</span></div>' +
      '<button class="full" style="margin-top:8px" data-act="open-file" data-id="' + mine.id + '">🔍 Άνοιγμα και ζουμ</button>' +
      (canRemove(mine) ? '<button class="full" style="margin-top:8px" data-act="del-file" data-id="' + mine.id + '">🗑 Διαγραφή (για να επισυνάψεις το νέο)</button>' : '<p class="muted small" style="margin:8px 0 0">🔒 ' + lockNote() + '</p>');
  } else {
    h += '<p class="muted">Επισύναψε το διαιτολόγιο που σου έδωσε ο διαιτολόγος σου (ένα αρχείο PDF ή Word).</p>' +
      '<label class="btn pri full">📎 Επισύναψη διαιτολογίου<input class="hidden-input" type="file" accept="' + DOC_ACCEPT + '" data-change="add-file" data-kind="diet"></label><p class="muted small" style="margin:6px 0 0">Μόνο αρχεία .pdf, .doc, .docx.</p>';
  }
  if (!S.plan || !planFor(todayKey())) {
    const N = S.settings.planDays || 7;
    h += '<label style="margin-top:12px">Ημέρες του διαιτολογίου μου</label><div class="days7" style="grid-template-columns:repeat(6,1fr)">' + [3, 4, 5, 6, 7, 8].map(n => '<button class="chip" data-act="plan-ndays" data-v="' + n + '" aria-pressed="' + (N === n) + '">' + n + '</button>').join('') + '</div>' +
      '<p class="muted small" style="margin:6px 0 0">' + (mine && mine.days ? 'Βρέθηκαν ' + mine.days + ' ημέρες στο αρχείο. ' : '') + 'Στην αρχική θα διαλέγεις από 1η έως ' + N + 'η ημέρα.</p>';
  }
  office.forEach(f => h += fileRow(f));
  h += '<p class="small" style="margin:10px 0 0"><label class="link">Έχω αρχείο προγράμματος από το γραφείο (.json)<input class="hidden-input" type="file" accept=".json,application/json" data-change="import-pkg"></label></p></div>';
  if (S.plan) {
    h += '<div class="card">';
    if (pd != null && TP) {
      h += '<h2>Σήμερα ακολουθείς: ' + (pd + 1) + 'η ημέρα</h2>';
      const day = TP.days[pd];
      TP.meals.forEach(m => { const t = day && day.cells[m.id]; if (t) h += '<div class="item"><b>' + esc(m.name) + '</b><div class="plan">' + esc(t) + '</div></div>'; });
      h += '<p class="muted small" style="margin:10px 0 0"><button class="link" data-act="goto-today">Άλλαξέ το από την καρτέλα Σήμερα</button></p>';
    } else {
      h += '<h2>Ημέρα διαιτολογίου</h2><p class="muted">Διάλεξε στην καρτέλα Σήμερα ποια ημέρα κάνεις.</p><button class="full" data-act="goto-today">Μετάβαση στην καρτέλα Σήμερα</button>';
    }
    h += '<button class="full" style="margin-top:10px" data-act="show-plan">Προβολή όλου του προγράμματος</button></div>';
    if (S.plan.instr) h += '<div class="card"><h2>Προσωπικές οδηγίες του διαιτολόγου</h2><div style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(S.plan.instr) + '</div><p class="muted small" style="margin:8px 0 0">Ισχύουν για το διαιτολόγιο' + (S.plan.start ? ' με έναρξη ' + esc(fmtFull(S.plan.start)) : '') + '. Δεν μπορείς να τις αλλάξεις από την εφαρμογή.</p></div>';
    const olds = oldPlans();
    if (olds.length) {
      h += '<div class="card"><h2>Προηγούμενα διαιτολόγια</h2><p class="muted small">Αν θες να βλέπεις μόνο το τρέχον, μπορείς να τα διαγράψεις. Οι καταγραφές και τα σκορ των ημερών που έχουν ήδη περάσει διατηρούνται.</p>' +
        olds.map(p => '<div class="item row between"><span>Διαιτολόγιο με έναρξη ' + esc(fmtFull(p.start || p.issued || '')) + '</span><button data-act="del-plan" data-id="' + esc(p.id) + '" aria-label="Διαγραφή διαιτολογίου">🗑</button></div>').join('') +
        (olds.length > 1 ? '<button class="full" style="margin-top:8px" data-act="del-plan" data-id="*">Διαγραφή όλων των προηγούμενων</button>' : '') + '</div>';
    }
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
/* Από το επισυναπτόμενο διαιτολόγιο: γεύματα × ημέρες, οδηγίες, όνομα. Αν δεν διαβαστεί ο πίνακας, μόνο ο αριθμός ημερών. */
async function dietFromFile(meta, blob, k) {
  toast('Ανάγνωση του διαιτολογίου…');
  let T = null; try { T = await parseDietTable(blob, k); } catch (e) { T = null; }
  if (T) {
    const ids = T.meals.map((m, i) => 'm' + (i + 1));
    const P = { id: 'C' + uid().slice(0, 8), issued: todayKey(), start: todayKey(), src: 'client', fileId: meta.id, instr: T.instr || '',
      meals: T.meals.map((m, i) => ({ id: ids[i], name: m.name })), days: T.days.map((note, j) => ({ cells: Object.fromEntries(T.meals.map((m, i) => [ids[i], m.cells[j] || ''])), note })) };
    S.plans.push(P); S.plan = planListOf(S.plans).slice(-1)[0];
    meta.days = P.days.length; S.settings.planDays = P.days.length; meta.plan = P.id;
    if (T.name && !(S.settings.clientName || '').trim()) S.settings.clientName = T.name;
    save(); setTimeout(() => toast('Βρέθηκαν ' + P.meals.length + ' γεύματα × ' + P.days.length + ' ημέρες. Τα γεύματα κάθε ημέρας εμφανίζονται πλέον αυτόματα στο «Σήμερα».'), 400);
    return;
  }
  try { const nd = parseDietDays(await docLines(blob, k)); if (nd) { meta.days = nd; S.settings.planDays = nd; } } catch (e) { }
  setTimeout(() => toast('Δεν αναγνωρίστηκε πίνακας γευμάτων στο αρχείο. Μπορείς να ορίσεις τα γεύματα χειροκίνητα παρακάτω.'), 400);
}
/* Διαιτολόγια παλαιότερα από αυτό που ισχύει σήμερα και δεν έχουν ήδη διαγραφεί */
function oldPlans() {
  const cur = planFor(todayKey()); if (!cur) return [];
  const arr = planListOf(S.plans), i = arr.indexOf(cur);
  return arr.slice(0, Math.max(0, i)).filter(p => !p.archived && p !== S.plan);
}
function fileRow(f) {
  return '<div class="item row"><div class="grow"><div style="overflow-wrap:anywhere">' + fileIcon(f) + esc(f.name) + '</div><div class="muted small">Εισήχθη ' + esc(fmtShort(f.added)) + ' · ' + nf(f.size / 1024, 0) + ' KB' + (f.src === 'office' ? ' · από το γραφείο' : '') + '</div></div>' +
    '<button data-act="open-file" data-id="' + f.id + '">Άνοιγμα</button>' + (f.src === 'office' ? '' : '<button data-act="del-file" data-id="' + f.id + '" aria-label="Διαγραφή αρχείου">🗑</button>') + '</div>';
}

function vWater() {
  const k = ui.day, isToday = k === todayKey(), ml = (S.logs[k] || {}).water || 0;
  let h = '<h1>Ενυδάτωση</h1><p class="muted">Καταγράφεις πόσο νερό ήπιες. Δεν υπάρχει στόχος ούτε βαθμολογία.</p>';
  h += '<div class="daynav"><button data-act="day-prev" aria-label="Προηγούμενη ημέρα">‹</button><div class="t"><div class="tt">' + esc(isToday ? 'Σήμερα' : fmtLong(k)) + '</div><div class="dd">' + esc(fmtLong(k)) + '</div></div><button data-act="day-next" aria-label="Επόμενη ημέρα"' + (isToday ? ' disabled' : '') + '>›</button></div>';
  h += '<div class="card" style="text-align:center"><div class="big">' + nf(ml, 0) + ' ml</div><div class="muted">' + nf(ml / GLASS_ML, 1) + ' ποτήρια (1 ποτήρι = ' + GLASS_ML + ' ml)</div>' +
    '<div class="row" style="justify-content:center;gap:16px;margin-top:14px"><button class="wbtn" data-act="water" data-d="-1" aria-label="Αφαίρεση ενός ποτηριού"' + (ml <= 0 ? ' disabled' : '') + '>−</button><button class="wbtn pri" data-act="water" data-d="1" aria-label="Προσθήκη ενός ποτηριού">+</button></div></div>';
  h += hydrationStatsCard();
  h += '<div class="card"><h2>Τελευταίες 7 ημέρες</h2>';
  for (let i = 0; i < 7; i++) { const d = addDays(todayKey(), -i), v = (S.logs[d] || {}).water || 0; h += '<div class="item row between"><span class="muted" style="text-transform:capitalize">' + esc(i === 0 ? 'Σήμερα' : fmtLong(d)) + '</span><b>' + (v ? nf(v, 0) + ' ml' : '–') + '</b></div>'; }
  return h + '</div>';
}

/* ---------- σύσταση σώματος ---------- */
const BM = [['weight', 'Βάρος', 'kg'], ['fm', 'Λιπώδης μάζα', 'kg'], ['fat', 'Λίπος', '%'], ['muscle', 'Μυϊκή μάζα', 'kg'], ['bmi', 'ΔΜΣ (BMI)', 'kg/m²'], ['tbw', 'Συνολικό νερό σώματος (TBW)', 'kg']];
const bodySorted = () => S.body.map((b, i) => [b, i]).sort((x, y) => x[0].date.localeCompare(y[0].date) || x[1] - y[1]).map(x => x[0]); // παλαιότερη → νεότερη
function knownHeight(b) { // το ύψος των ενηλίκων δεν αλλάζει: της ίδιας μέτρησης, αλλιώς το πιο πρόσφατο γνωστό
  if (b && b.height) return b.height;
  const h = bodySorted().filter(x => x.height).pop();
  return h ? h.height : (S.settings.height || null);
}
function bodyMetrics(b) {
  const w = b.weight ?? null, f = b.fat ?? null, h = knownHeight(b);
  return {
    weight: w, fat: f, muscle: b.muscle ?? null, visceral: b.visceral ?? null,
    fm: b.fm != null ? b.fm : (w != null && f != null ? w * f / 100 : null),       // λιπώδης μάζα = βάρος × λίπος% / 100
    bmi: b.bmi != null ? b.bmi : (w != null && h ? w / Math.pow(h / 100, 2) : null), // ΔΜΣ = βάρος / ύψος²
    tbw: b.tbw != null ? b.tbw : (w != null && b.water != null ? w * b.water / 100 : null)
  };
}
function bmDelta(d, u) {
  if (Math.abs(d) < 0.05) return 'αμετάβλητο';
  return (d > 0 ? '+' : '−') + nf(Math.abs(d)) + ' ' + (u === '%' ? 'π.μ.' : u);
}
function bodyVals(b) { const m = bodyMetrics(b); return BM.filter(([k]) => m[k] != null).map(([k, lb, u]) => [lb, nf(m[k]) + ' ' + u]); }

/* Κύκλος = το διάστημα από το τελευταίο ραντεβού (που έχει φτάσει) μέχρι το επόμενο.
   Σε κάθε κύκλο: ένα διαιτολόγιο και μία μέτρηση. Διαγραφή μόνο μετά το ραντεβού (ή την ίδια ημέρα, για διόρθωση λάθους).
   Οι καταγραφές της ημέρας δεν κλειδώνουν ποτέ, ακόμη κι αν το ραντεβού άλλαξε τηλεφωνικά και δεν ενημερώθηκε η εφαρμογή. */
const apptKnown = () => !!apptInfo() || (S.apptPast || []).length > 0;
function cycleStart() { const ai = apptInfo(); let c = prevApptKey(); if (ai && ai.days <= 0 && ai.key > c) c = ai.key; return c; }
const addedOf = x => x.added || x.date || '';
function canRemove(x) {
  if (!x || x.src === 'office') return false;
  const t = todayKey(), cs = cycleStart();
  return !apptKnown() || addedOf(x) === t || (cs && addedOf(x) < cs);
}
function lockNote() {
  const ai = apptInfo();
  return ai && ai.days > 0 ? 'Μπορεί να αλλάξει από την ημέρα του ραντεβού (' + fmtDMY(ai.key) + '). Αν το ραντεβού άλλαξε, διόρθωσέ το στην καρτέλα «Ραντεβού».' : 'Μπορεί να αλλάξει μετά το επόμενο ραντεβού.';
}
const fmtDMY = k => k ? k.slice(8, 10) + '/' + k.slice(5, 7) + '/' + k.slice(0, 4) : '';
function canAddBody() {
  if (!apptKnown()) return !S.body.some(b => addedOf(b) === todayKey());
  const cs = cycleStart();
  return !S.body.some(b => addedOf(b) >= (cs || '0000'));
}

function vBody() {
  const asc = bodySorted(), last = asc[asc.length - 1];
  const srcTag = b => b.src === 'office' ? '<span class="tag">🔒 από το γραφείο</span>' : '<span class="tag">καταχώρηση δική σου</span>';
  let h = '<h1>Σύσταση σώματος</h1>';
  // 1. νέα μέτρηση (μία ανά διάστημα ραντεβού)
  const addOK = canAddBody();
  if (addOK) {
    const open = !last || ui.nbOpen;
    h += '<details class="card hl" data-dt="nb"' + (open ? ' open' : '') + '><summary><b>📏 ' + (last ? 'Η νέα μου μέτρηση' : 'Η μέτρησή μου') + '</b></summary>' +
      '<p class="muted small" style="margin:6px 0 8px">Ανέβασε το αρχείο της ανάλυσης σύστασης σώματος. Οι τιμές συμπληρώνονται αυτόματα από το αρχείο· έλεγξέ τες πριν την αποθήκευση.</p>' +
      '<form data-form="body"><label class="btn pri full">📎 Επιλογή αρχείου PDF ή Word<input class="hidden-input" type="file" accept="' + DOC_ACCEPT + '" data-change="body-file"></label>' +
      '<p class="muted small" id="nb-name" style="margin:6px 0 0">' + (ui.nbFile ? esc(ui.nbName) + ' <button type="button" class="link" data-act="nb-clear">Αφαίρεση</button>' : 'Μόνο αρχεία .pdf, .doc, .docx.') + '</p>' +
      '<div class="pv" id="nb-pv"' + (ui.nbFile ? '' : ' hidden') + '></div><div id="nb-auto"></div>' +
      '<label for="nbd">Ημερομηνία μέτρησης</label><input type="date" id="nbd" value="' + esc(todayKey()) + '" max="' + todayKey() + '" required>' +
      '<div class="grid2">' + [['nbw', 'Βάρος (kg)'], ['nbfm', 'Λιπώδης μάζα (kg)'], ['nbf', 'Λίπος (%)'], ['nbm', 'Μυϊκή μάζα (kg)'], ['nbb', 'ΔΜΣ (BMI)'], ['nbt', 'TBW – νερό σώματος (kg)']]
        .map(([id, lb]) => '<div><label for="' + id + '">' + lb + '</label><input type="text" id="' + id + '" inputmode="decimal" autocomplete="off"></div>').join('') + '</div>' +
      '<p class="muted small" style="margin:6px 0 0">Αν κάποια τιμή λείπει από το έγγραφο: η λιπώδης μάζα υπολογίζεται από βάρος × λίπος %, και ο ΔΜΣ από το βάρος και το ύψος (αν είναι γνωστό).</p>' +
      '<button class="pri full" type="submit" style="margin-top:10px">Αποθήκευση μέτρησης</button></form></details>';
  } else {
    h += '<div class="banner soft">📏 Η μέτρηση αυτού του διαστήματος έχει καταχωρηθεί. «Η νέα μου μέτρηση» θα εμφανιστεί εδώ την ημέρα του επόμενου ραντεβού' + (apptInfo() && apptInfo().days > 0 ? ' (' + fmtDMY(apptInfo().key) + ')' : '') + '. Αν το ραντεβού άλλαξε, διόρθωσέ το στην καρτέλα «Ραντεβού».</div>';
  }
  // 2. τελευταία μέτρηση: προεπισκόπηση + ανάλυση τρεχόντων δεδομένων
  if (!last) h += '<div class="card"><p class="muted" style="margin:0">Δεν υπάρχει ακόμη μέτρηση.</p></div>';
  else {
    h += '<div class="card"><div class="row between"><h2 style="margin:0">Τελευταία μέτρηση</h2>' + srcTag(last) + '</div><p class="muted" style="margin:2px 0 10px">' + esc(fmtFull(last.date)) + '</p>';
    if (last.fileId) h += pvBox(last.fileId) + '<button class="full" style="margin-top:8px" data-act="open-file" data-id="' + esc(last.fileId) + '">📎 Άνοιγμα ανάλυσης σύστασης σώματος</button>';
    const m = bodyMetrics(last), rows = BM.filter(([k]) => m[k] != null);
    h += '<h3>Ανάλυση τρεχόντων δεδομένων</h3>' + (rows.length ? '<table class="cmp bt"><tbody>' + rows.map(([k, lb, u]) => '<tr><th>' + esc(lb) + '</th><td>' + nf(m[k]) + ' ' + u + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted small">Δεν έχουν καταχωρηθεί τιμές.</p>') +
      '<p class="muted small" style="margin:8px 0 0">Ο ΔΜΣ δεν ξεχωρίζει λίπος από μυϊκή μάζα· σε αθλούμενους μπορεί να είναι υψηλός χωρίς αυξημένο λίπος. Συγκρίσιμες μετρήσεις θέλουν την ίδια συσκευή και παρόμοιες συνθήκες (ώρα, νηστεία, ενυδάτωση, χωρίς προηγούμενη άσκηση).</p>';
    if (last.src !== 'office') h += canRemove(last) ? '<button class="full" style="margin-top:10px" data-act="del-body" data-id="' + esc(last.id) + '">🗑 Διαγραφή μέτρησης</button>' : '<p class="muted small" style="margin:8px 0 0">🔒 ' + lockNote() + '</p>';
    h += '</div>';
  }
  // 3. πρόοδος: μόνο βάρος και λιπώδης μάζα
  if (asc.length > 1) {
    const first = asc[0], prev = asc[asc.length - 2], lm = bodyMetrics(last), pm = bodyMetrics(prev), fm0 = bodyMetrics(first);
    const line = ([k, lb, u]) => lm[k] == null ? '' : '<tr><th>' + lb + '</th><td>' + nf(lm[k]) + ' ' + u + '</td><td>' + (pm[k] != null ? bmDelta(lm[k] - pm[k], u) : '–') + '</td>' + (asc.length > 2 ? '<td>' + (fm0[k] != null ? bmDelta(lm[k] - fm0[k], u) : '–') + '</td>' : '') + '</tr>';
    h += '<div class="card"><h2>Η πρόοδός μου</h2><table class="cmp bt"><thead><tr><th></th><th>Τώρα</th><th>Από ' + esc(fmtDMY(prev.date)) + '</th>' + (asc.length > 2 ? '<th>Από την αρχή (' + esc(fmtDMY(first.date)) + ')</th>' : '') + '</tr></thead><tbody>' +
      line(['weight', 'Βάρος', 'kg']) + line(['fm', 'Λιπώδης μάζα', 'kg']) + '</tbody></table>';
    h += '<h3>Όλες οι μετρήσεις</h3>';
    for (let i = asc.length - 1; i >= 0; i--) {
      const b = asc[i], p = asc[i - 1], m = bodyMetrics(b), q = p ? bodyMetrics(p) : null;
      const part = (k, lb) => m[k] == null ? '' : lb + ': <b>' + nf(m[k]) + ' kg</b>' + (q && q[k] != null ? ' <span class="muted">(' + bmDelta(m[k] - q[k], 'kg') + ')</span>' : '');
      h += '<div class="item row between"><div><b>' + esc(fmtDMY(b.date)) + '</b>' + (b.src === 'office' ? ' 🔒' : '') + '<div class="small">' + [part('weight', 'Βάρος'), part('fm', 'Λιπώδης μάζα')].filter(Boolean).join(' · ') + '</div></div>' +
        (b.fileId ? '<button data-act="open-file" data-id="' + esc(b.fileId) + '" aria-label="Άνοιγμα ανάλυσης">📎</button>' : '') + (b !== last && canRemove(b) ? '<button data-act="del-body" data-id="' + esc(b.id) + '" aria-label="Διαγραφή μέτρησης">🗑</button>' : '') + '</div>';
    }
    h += '</div>';
    [['weight', 'Εξέλιξη βάρους'], ['fm', 'Εξέλιξη λιπώδους μάζας']].forEach(([k, t]) => { const s = asc.map(b => ({ k: b.date, v: bodyMetrics(b)[k] })).filter(p => p.v != null); if (s.length >= 2) h += '<div class="card"><h2>' + t + '</h2>' + chart(s, 'kg') + '</div>'; });
  }
  const linked = new Set(S.body.map(b => b.fileId).filter(Boolean)), loose = S.files.filter(f => f.kind === 'body' && !linked.has(f.id));
  if (loose.length) h += '<div class="card"><h2>Άλλα αρχεία ανάλυσης</h2>' + loose.map(fileRow).join('') + '</div>';
  return h;
}

function vMove() {
  let h = '<h1>Άσκηση</h1><p class="muted">Την άσκηση την καταγράφεις για κάθε ημέρα ξεχωριστά, στην καρτέλα «Σήμερα». Πάτα μια ημέρα για να την ανοίξεις.</p>';
  h += exerciseStatsCard();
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
      '<button class="pri full" data-act="ics">📅 Προσθήκη στο ημερολόγιο της συσκευής</button>' +
      '<p class="muted small" style="margin:6px 0 0">Με υπενθύμιση <b>' + (al.early ? 'στις 20:00 την προηγούμενη ημέρα' : 'στις 09:00 την ίδια ημέρα') + '</b>. Έλεγξε την ειδοποίηση στο ημερολόγιό σου, γιατί ορισμένα ημερολόγια μπορεί να την αγνοήσουν ή να την αλλάξουν.</p>' +
      '<a class="btn full" style="margin-top:10px" href="' + esc(gcalURL(S.appt.dt)) + '" target="_blank" rel="noopener">📆 Προσθήκη στο Google Calendar</a>' +
      '<p class="muted small" style="margin:6px 0 0">Ανοίγει το Google Calendar με έτοιμο το ραντεβού· πατάς «Αποθήκευση». Εκεί ισχύει η δική σου προεπιλεγμένη ειδοποίηση, την οποία μπορείς να αλλάξεις στο συμβάν.</p>';
  }
  const am = APPT_RE.exec(a.dt || ''), hs = [], ms = [];
  for (let i = 7; i <= 22; i++) hs.push(pad(i)); if (am && !hs.includes(am[4])) hs.push(am[4]);
  for (let i = 0; i < 60; i += 5) ms.push(pad(i)); if (am && !ms.includes(am[5])) ms.push(am[5]);
  const opts = (arr, cur) => '<option value="">--</option>' + arr.sort().map(v => '<option' + (v === cur ? ' selected' : '') + '>' + v + '</option>').join('');
  h += '<form data-form="appt"><label for="add">Ημερομηνία (ηη/μμ/εεεε)</label><input type="text" id="add" data-in="dmy" inputmode="numeric" maxlength="10" placeholder="ηη/μμ/εεεε" value="' + (am ? am[3] + '/' + am[2] + '/' + am[1] : '') + '" autocomplete="off" required>' +
    '<label for="ahh">Ώρα (ώρα Ελλάδας)</label><div class="row"><select id="ahh" aria-label="Ώρα" style="width:auto">' + opts(hs, am && am[4]) + '</select><b>:</b><select id="amm" aria-label="Λεπτά" style="width:auto">' + opts(ms, am && am[5]) + '</select></div>' +
    '<label for="an">Σημείωση</label><input type="text" id="an" value="' + esc(a.note || '') + '" autocomplete="off">' +
    '<div class="row" style="margin-top:12px"><button class="pri grow" type="submit">Αποθήκευση</button>' + (ai ? '<button type="button" data-act="clear-appt">Διαγραφή</button>' : '') + '</div></form></div>';
  h += notesCard();
  h += '<div class="card"><h2>Αναφορά για τον διαιτολόγο</h2><p class="muted small">Φτιάχνει την αναφορά «' + APP_NAME + ' — Progress Report» (PDF) με όσα κατέγραψες. Βλέπεις πρώτα προεπισκόπηση και εσύ αποφασίζεις αν και πώς θα τη στείλεις.</p>' +
    '<div class="row"><div class="grow"><label for="rf" style="margin-top:0">Από</label><input type="date" id="rf" data-in="repfrom" value="' + esc(ui.repFrom) + '"></div><div class="grow"><label for="rt" style="margin-top:0">Έως</label><input type="date" id="rt" data-in="repto" value="' + esc(ui.repTo) + '"></div></div>' +
    (prev ? '<p class="muted small" style="margin:6px 0 0">Προεπιλογή: από το προηγούμενο ραντεβού (' + esc(fmtFull(prev)) + ') έως σήμερα.</p>' : '<p class="muted small" style="margin:6px 0 0">Δεν υπάρχει καταγεγραμμένο προηγούμενο ραντεβού. Διάλεξε ημερομηνία έναρξης.</p>') +
    '<button class="pri full" style="margin-top:12px" data-act="open-report">Αποστολή στον διαιτολόγο μου</button></div>';
  h += compareCard() + historyCard();
  h += '<div class="card"><h2>Τα στοιχεία μου</h2><label for="cn" style="margin-top:0">Όνομα (θα φαίνεται στην αναφορά)</label><input type="text" id="cn" data-in="setting" data-k="clientName" value="' + esc(S.settings.clientName) + '" autocomplete="name"></div>';
  h += backupCard();
  h += '<p class="muted small" style="text-align:center">Δεν γίνεται αποστολή δεδομένων πουθενά χωρίς δική σου ενέργεια. Η εφαρμογή δεν αντικαθιστά την ιατρική ή διατροφική συμβουλή. <button class="link" data-act="privacy">Ενημέρωση απορρήτου</button> · <button class="link" data-act="onboard">Οδηγός χρήσης</button></p>';
  return h;
}

/* ---------- render ---------- */
function render(keepScroll) {
  const y = window.scrollY;
  const views = { today: vToday, plan: vPlan, water: vWater, body: vBody, move: vMove, appt: vAppt };
  let pre = '';
  if (ui.updateReady) pre += '<div class="banner info">🔄 Υπάρχει νέα έκδοση της εφαρμογής. <button class="link" data-act="app-reload">Ανανέωση τώρα</button></div>';
  if (!persistOK) pre += '<div class="banner warn">⚠️ Σε αυτό το περιβάλλον ο περιηγητής δεν επιτρέπει αποθήκευση. Τα στοιχεία θα χαθούν όταν κλείσεις τη σελίδα.</div>';
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!ui.installDismissed && !standalone && window.top === window.self && location.protocol.indexOf('http') === 0 && isIOS)
    pre += '<div class="banner info">📲 Για να τη χρησιμοποιείς σαν εφαρμογή και να μη χάνονται τα δεδομένα: πάτα <b>Κοινοποίηση</b> και μετά <b>«Προσθήκη στην αρχική οθόνη»</b>. <button class="link" data-act="dismiss-install">Κατάλαβα</button></div>';
  $('#app').innerHTML = headerHTML() + pre + views[ui.tab]();
  $('#nav').innerHTML = TABS.map(t => '<button data-act="tab" data-v="' + t[0] + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '><span class="ic">' + t[1] + '</span>' + t[2] + '</button>').join('');
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  if (ui.tab === 'appt') refreshStorageInfo();
  hydratePreviews();
  if (ui.tab === 'body' && ui.nbFile) { const b = $('#nb-pv'); if (b) fillPreview(b, ui.nbFile, kindOfMeta(ui.nbFile), false); }
}

/* ---------- ενέργειες ---------- */
function ensureLog(k) { return S.logs[k] || (S.logs[k] = { m: {}, note: '' }); }
function stampPlan(k, l) { if (!l.plan) { const p = planFor(k); if (p) l.plan = p.id; } } // η καταγραφή δένεται με την έκδοση διαιτολογίου
const A = {
  tab(el) { ui.tab = el.dataset.v; render(); },
  'day-prev'() { ui.day = addDays(ui.day, -1); ui.calAnchor = null; render(); },
  'day-next'() { if (ui.day < todayKey()) { ui.day = addDays(ui.day, 1); ui.calAnchor = null; render(); } },
  'day-today'() { ui.day = todayKey(); ui.calAnchor = null; render(); },
  'goto-day'(el) { ui.day = el.dataset.k; ui.calAnchor = null; ui.tab = 'today'; render(); },
  'goto-today'() { ui.day = todayKey(); ui.calAnchor = null; ui.tab = 'today'; render(); },
  async 'plan-day'(el) {
    const v = parseInt(el.dataset.v, 10), k = ui.day, l = ensureLog(k);
    const hasRec = Object.values(l.m || {}).some(e => e && e.s);
    if (hasRec && !await confirmBox('Έχεις ήδη καταγράψει γεύματα για αυτή την ημερομηνία. Αν αλλάξεις την ημέρα του διαιτολογίου, οι καταγραφές σου παραμένουν, αλλά θα αντιστοιχούν στα γεύματα της νέας ημέρας και το σκορ μπορεί να αλλάξει. Συνέχεια;', 'Αλλαγή ημέρας')) return;
    stampPlan(k, l);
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
    S.plan.days.forEach((d, i) => { h += '<h3>' + (i + 1) + 'η ημέρα' + (d.note ? ' ' + esc(d.note) : '') + '</h3>'; S.plan.meals.forEach(m => { if (d.cells[m.id]) h += '<p style="margin:0 0 6px"><b>' + esc(m.name) + '</b><br><span class="plan">' + esc(d.cells[m.id]) + '</span></p>'; }); });
    openModal(h + '<button class="full" style="margin-top:12px" data-act="close-modal">Κλείσιμο</button>');
  },
  'add-workout'() {
    if (!ui.wTypes.length) return toast('Επίλεξε είδος άσκησης');
    const mins = $$('#wmins .wmin').map(i => parseInt(i.value, 10));
    if (mins.some(m => !(m > 0 && m <= 600))) return toast('Γράψε τη διάρκεια σε λεπτά για κάθε άσκηση');
    ui.wTypes.forEach((t, i) => { let type = t; if (t === 'Άλλο') type = (($('#wo') || {}).value || '').trim() || 'Άλλο'; S.workouts.push({ id: uid(), date: ui.day, type, min: mins[i], rpe: null, note: '' }); });
    const l = ensureLog(ui.day); l.rest = false; const n = ui.wTypes.length;
    ui.wTypes = []; save(); askPersist(); toast(n > 1 ? 'Αποθηκεύτηκαν ' + n + ' ασκήσεις' : 'Η άσκηση αποθηκεύτηκε'); render(true);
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
    stampPlan(ui.day, l);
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
    if (!canRemove(S.files.find(f => f.id === el.dataset.id))) return toast('🔒 ' + lockNote());
    if (!await confirmBox('Να διαγραφεί το αρχείο από αυτή τη συσκευή;', 'Διαγραφή')) return;
    const id = el.dataset.id, fm = S.files.find(f => f.id === id); S.files = S.files.filter(f => f.id !== id); S.body.forEach(b => { if (b.fileId === id) b.fileId = null; });
    if (fm && fm.plan && !Object.values(S.logs).some(l => l && l.plan === fm.plan)) { S.plans = S.plans.filter(p => p.id !== fm.plan); S.plan = S.plans.length ? planListOf(S.plans).slice(-1)[0] : null; }
    await idb.del(id); forgetPreview(id); save(); render(true);
  },
  async 'del-plan'(el) {
    const all = el.dataset.id === '*', targets = all ? oldPlans() : oldPlans().filter(p => p.id === el.dataset.id);
    if (!targets.length) return;
    if (!await confirmBox((all ? 'Να διαγραφούν όλα τα προηγούμενα διαιτολόγια;' : 'Να διαγραφεί αυτό το προηγούμενο διαιτολόγιο;') + ' Θα διαγραφούν τα γεύματα, οι οδηγίες και το αρχείο του από τη συσκευή. Οι καταγραφές και τα σκορ των ημερών που πέρασαν διατηρούνται.', 'Διαγραφή')) return;
    for (const p of targets) {
      p.days = p.days.map(() => ({ cells: {} })); p.instr = ''; p.archived = true;
      const fs = S.files.filter(f => f.src === 'office' && f.kind === 'diet' && f.pkg === p.id);
      for (const f of fs) await idb.del(f.id);
      S.files = S.files.filter(f => !fs.includes(f));
    }
    save(); toast(targets.length === 1 ? 'Το διαιτολόγιο διαγράφηκε' : 'Τα διαιτολόγια διαγράφηκαν'); render(true);
  },
  'use-name'(el) { S.settings.clientName = el.dataset.v; save(); el.replaceWith(document.createTextNode('✓ Ενημερώθηκε.')); },
  'plan-ndays'(el) { S.settings.planDays = +el.dataset.v; save(); render(true); },
  'nb-clear'() { ui.nbFile = null; ui.nbName = ''; const b = $('#nb-pv'); if (b) { b.hidden = true; b.innerHTML = ''; } const n = $('#nb-name'); if (n) n.textContent = 'Επιτρέπονται μόνο αρχεία .pdf, .doc, .docx.'; },
  'all-ok'() {
    const k = ui.day; if (S.plan && dayPd(k) == null) return toast('Διάλεξε πρώτα ποια ημέρα του διαιτολογίου ακολούθησες.');
    const l = ensureLog(k); stampPlan(k, l); let n = 0;
    dayMeals(k).forEach(m => { const e = l.m[m.id]; if (!e || !e.s) { l.m[m.id] = { s: 'ok', t: (e && e.t) || '', n: m.name }; n++; } });
    save(); askPersist(); render(true);
    toast(n + (n === 1 ? ' γεύμα σημειώθηκε' : ' γεύματα σημειώθηκαν') + ' ως «Ακολούθησα». Άλλαξε όποιο δεν έγινε ακριβώς έτσι.');
  },
  'goto-backup'() { ui.tab = 'appt'; render(); setTimeout(() => { const b = $('#backup'); if (b) b.scrollIntoView({ block: 'start' }); }, 30); },
  'bk-snooze'() { S.settings.bkSnooze = addDays(todayKey(), 7); save(); render(true); },
  'app-reload'() { location.reload(); },
  async 'del-body'(el) {
    if (!canRemove(S.body.find(x => x.id === el.dataset.id))) return toast('🔒 ' + lockNote());
    if (!await confirmBox('Να διαγραφεί αυτή η μέτρηση (και το αρχείο της, αν υπάρχει);', 'Διαγραφή')) return;
    const b = S.body.find(x => x.id === el.dataset.id);
    if (b && b.fileId) { S.files = S.files.filter(f => f.id !== b.fileId); await idb.del(b.fileId); forgetPreview(b.fileId); }
    S.body = S.body.filter(x => x.id !== el.dataset.id); save(); render(true);
  },
  async 'del-workout'(el) {
    if (!await confirmBox('Να διαγραφεί αυτή η καταγραφή άσκησης;', 'Διαγραφή')) return;
    S.workouts = S.workouts.filter(w => w.id !== el.dataset.id); save(); render(true);
  },
  wtype(el) {
    const v = el.dataset.v, keep = $$('#wmins .wmin').map(i => i.value), prev = ui.wTypes.slice();
    ui.wTypes = ui.wTypes.includes(v) ? ui.wTypes.filter(x => x !== v) : ui.wTypes.concat(v);
    $$('#wchips .chip').forEach(c => c.setAttribute('aria-pressed', String(ui.wTypes.includes(c.dataset.v))));
    const wo = ($('#wo') || {}).value || '';
    $('#wmins').innerHTML = wMinsHTML();
    ui.wTypes.forEach((t, i) => { const j = prev.indexOf(t); if (j >= 0 && keep[j]) $$('#wmins .wmin')[i].value = keep[j]; });
    if ($('#wo')) $('#wo').value = wo;
  },
  'clear-appt'() { const ai = apptInfo(); if (ai && ai.days < 0) rememberAppt(null); S.appt = null; save(); render(true); },
  ics() {
    const ai = apptInfo(); if (!ai) return;
    const al = alarmFor(S.appt.dt);
    download('Ραντεβού-με-Διαιτολόγο.ics', makeICS(S.appt.dt), 'text/calendar;charset=utf-8');
    if (al.utcMs < Date.now()) toast('Η ώρα υπενθύμισης (' + al.local + ') έχει ήδη περάσει. Όρισε χειροκίνητα μια υπενθύμιση στο ημερολόγιό σου.');
    else toast('Άνοιξε το αρχείο για να μπει στο ημερολόγιο. Έλεγξε την ειδοποίηση στο ημερολόγιό σου.');
  },
  'open-report'() { openReport(); },
  'dismiss-install'() { ui.installDismissed = true; render(true); },
  'close-modal'(el, ev) { if (ev.target === el || el.tagName === 'BUTTON') closeModal(); }
};
const INPUT = {
  dmy(el) { // ηη/μμ/εεεε: οι κάθετες μπαίνουν αυτόματα
    const d = el.value.replace(/\D/g, '').slice(0, 8);
    const v = d.length > 4 ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4) : d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
    if (v !== el.value) el.value = v;
  },
  mealcomment(el) {
    const l = ensureLog(ui.day), id = el.dataset.meal, e = l.m[id];
    stampPlan(ui.day, l);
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
  async 'body-file'(el) {
    const f = el.files[0]; el.value = ''; if (!f) return;
    if (f.size > 25 * 1024 * 1024) return toast('Το αρχείο είναι πολύ μεγάλο (πάνω από 25 MB).');
    const k = await docKind(f);
    if (!k) return toast('Το «' + f.name + '» δεν είναι PDF ή Word. Επιτρέπονται μόνο αρχεία .pdf, .doc, .docx.');
    ui.nbFile = new Blob([f], { type: DOC_MIME[k] }); ui.nbName = f.name; ui.nbOpen = true;
    $('#nb-name').innerHTML = (k === 'pdf' ? '📄 ' : '📝 ') + esc(f.name) + ' <button type="button" class="link" data-act="nb-clear">Αφαίρεση</button>';
    const box = $('#nb-pv'); box.hidden = false; box.innerHTML = '<p class="muted small" style="margin:0">Φόρτωση προεπισκόπησης…</p>';
    fillPreview(box, ui.nbFile, k, false);
    // αυτόματη συμπλήρωση από το κείμενο του εγγράφου
    const au = $('#nb-auto'); au.innerHTML = '<p class="muted small">Ανάγνωση τιμών από το αρχείο…</p>';
    let r = null; try { r = parseBody(await docLines(ui.nbFile, k)); } catch (e) { r = null; }
    const cntV = x => x ? Object.entries(x.v).filter(([q, v]) => q !== 'height' && v != null).length : 0;
    if (k === 'pdf' && cntV(r) < 2) { // εικόνα (π.χ. Tanita / Soma Software): αναγνώριση χαρακτήρων στη συσκευή
      try { const o = await ocrTanita(ui.nbFile, t => { au.innerHTML = '<p class="muted small">⏳ ' + esc(t) + '</p>'; }); if (o && cntV(o) > cntV(r)) r = o; } catch (e) { }
    }
    const map = { weight: '#nbw', fm: '#nbfm', fat: '#nbf', muscle: '#nbm', bmi: '#nbb', tbw: '#nbt' }; let n = 0;
    $$('.grid2 input').forEach(i => i.classList.remove('auto'));
    if (r) {
      Object.entries(map).forEach(([key, sel]) => { const v = r.v[key], inp = $(sel); if (inp && v != null) { inp.value = String(v).replace('.', ','); inp.classList.add('auto'); n++; } });
      if (r.v.height) ui.nbHeight = r.v.height;
      if (r.date) $('#nbd').value = r.date;
      if (r.name) {
        const cur = (S.settings.clientName || '').trim();
        if (!cur) { S.settings.clientName = r.name; save(); }
        ui.nbNameFound = r.name;
      }
    }
    const nm = r && r.name ? (S.settings.clientName === r.name ? ' Το όνομα «' + esc(r.name) + '» μπήκε στα «Τα στοιχεία μου».' : ' Στο έγγραφο το όνομα είναι «' + esc(r.name) + '», διαφορετικό από το «' + esc(S.settings.clientName) + '» στα «Τα στοιχεία μου». <button type="button" class="link" data-act="use-name" data-v="' + esc(r.name) + '">Χρήση του «' + esc(r.name) + '»</button>') : '';
    au.innerHTML = n ? '<div class="banner info" style="margin:8px 0 0">✓ Συμπληρώθηκαν αυτόματα ' + n + ' από τις 6 τιμές (με πράσινο).' + nm + ' <b>Έλεγξέ τες με το έγγραφο</b> πριν την αποθήκευση· συμπλήρωσε ό,τι λείπει.</div>'
      : '<div class="banner warn" style="margin:8px 0 0">Δεν ήταν δυνατή η αυτόματη ανάγνωση τιμών' + (k === 'doc' ? ' από παλιό αρχείο .doc' : ' (π.χ. σαρωμένο έγγραφο ή άγνωστη μορφή)') + '.' + nm + ' Συμπλήρωσε τις τιμές από το έγγραφο.</div>';
  },
  async 'add-file'(el) {
    const kind = el.dataset.kind; let n = 0;
    if (kind === 'diet' && S.files.some(f => f.kind === 'diet' && f.src !== 'office')) return toast('Υπάρχει ήδη διαιτολόγιο. ' + lockNote());
    for (const file of [...el.files].slice(0, kind === 'diet' ? 1 : 10)) {
      if (file.size > 25 * 1024 * 1024) { toast('Το «' + file.name + '» είναι πολύ μεγάλο (πάνω από 25 MB)'); continue; }
      const k = await docKind(file);
      if (!k) { toast('Το «' + file.name + '» δεν είναι PDF ή Word. Επιτρέπονται μόνο αρχεία .pdf, .doc, .docx.'); continue; }
      const id = uid(), blob = new Blob([file], { type: DOC_MIME[k] });
      if (!await idb.put(id, blob) && idb.db) { await idb.del(id); toast('Δεν υπάρχει αρκετός χώρος στη συσκευή για το «' + file.name + '».'); continue; }
      const meta = { id, kind, name: file.name, type: DOC_MIME[k], size: file.size, added: todayKey() };
      S.files.push(meta); n++;
      if (kind === 'diet') await dietFromFile(meta, blob, k);
    }
    el.value = ''; if (n) { save(); askPersist(); toast(n === 1 ? 'Το αρχείο προστέθηκε' : n + ' αρχεία προστέθηκαν'); render(true); }
  },
  'import-pkg'(el) { importPkgFile(el); },
  'import'(el) { restoreFile(el); }
};
const FORM = {
  async body() {
    if (!canAddBody()) return toast('Η μέτρηση αυτού του διαστήματος έχει ήδη καταχωρηθεί.');
    const date = $('#nbd').value;
    if (!validDate(date) || date > todayKey()) return toast('Βάλε έγκυρη ημερομηνία μέτρησης (όχι μελλοντική).');
    const F = { weight: ['#nbw', 'Βάρος'], fm: ['#nbfm', 'Λιπώδης μάζα'], fat: ['#nbf', 'Λίπος'], muscle: ['#nbm', 'Μυϊκή μάζα'], bmi: ['#nbb', 'ΔΜΣ'], tbw: ['#nbt', 'TBW'] }, v = {};
    for (const [k, [sel, lb]] of Object.entries(F)) {
      const raw = $(sel).value.trim(), x = parseNum(raw);
      if (raw && x == null) return toast('Η τιμή «' + lb + '» δεν είναι αριθμός.');
      if (x != null && (x < LIM[k][0] || x > LIM[k][1])) return toast('Η τιμή «' + lb + '» είναι εκτός ορίων (' + LIM[k][0] + '–' + LIM[k][1] + '). Έλεγξε το έγγραφο.');
      v[k] = x;
    }
    if (!ui.nbFile && ['weight', 'fm', 'fat', 'muscle', 'tbw'].every(k => v[k] == null)) return toast('Επισύναψε το αρχείο της ανάλυσης ή συμπλήρωσε τουλάχιστον μία τιμή.');
    if (v.weight != null && ['muscle', 'tbw', 'fm'].some(k => v[k] != null && v[k] >= v.weight)) return toast('Η μυϊκή μάζα, η λιπώδης μάζα και το TBW πρέπει να είναι μικρότερα από το βάρος. Έλεγξε τις τιμές.');
    if (v.weight != null && v.fat != null && v.fm != null && Math.abs(v.weight * v.fat / 100 - v.fm) > Math.max(1.5, v.fm * 0.08) && !await confirmBox('Η λιπώδης μάζα (' + nf(v.fm) + ' kg) δεν ταιριάζει με βάρος × λίπος % (' + nf(v.weight * v.fat / 100) + ' kg). Είσαι σίγουρος ότι οι τιμές είναι σωστές;', 'Αποθήκευση')) return;
    let fileId = null;
    if (ui.nbFile) {
      fileId = uid();
      if (!await idb.put(fileId, ui.nbFile) && idb.db) { await idb.del(fileId); return toast('Δεν υπάρχει αρκετός χώρος στη συσκευή για το αρχείο.'); }
      S.files.push({ id: fileId, kind: 'body', name: ui.nbName || 'analysi', type: ui.nbFile.type, size: ui.nbFile.size, added: todayKey() });
    }
    S.body.push({ id: uid(), date, added: todayKey(), weight: v.weight, fm: v.fm, fat: v.fat, muscle: v.muscle, bmi: v.bmi, tbw: v.tbw, height: ui.nbHeight || null, water: null, visceral: null, note: '', fileId });
    if (ui.nbHeight) S.settings.height = ui.nbHeight;
    ui.nbFile = null; ui.nbName = ''; ui.nbOpen = false; ui.nbHeight = null;
    save(); askPersist(); toast('Η μέτρηση αποθηκεύτηκε'); render();
  },
  appt() {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec($('#add').value.trim());
    if (!m) return toast('Γράψε την ημερομηνία ως ηη/μμ/εεεε, π.χ. 08/01/2027.');
    const ymd = m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    if (!validDate(ymd)) return toast('Η ημερομηνία ' + $('#add').value.trim() + ' δεν υπάρχει.');
    if (ymd < todayKey()) return toast('Η ημερομηνία έχει ήδη περάσει.');
    const hh = $('#ahh').value, mm = $('#amm').value; if (!hh || !mm) return toast('Διάλεξε ώρα και λεπτά.');
    const dt = ymd + 'T' + hh + ':' + mm;
    if (S.appt && S.appt.dt !== dt) rememberAppt(dt);
    S.appt = { dt, place: '', note: $('#an').value.trim() }; save(); toast('Το ραντεβού αποθηκεύτηκε'); render(true);
  }
};

/* ---------- οδηγός πρώτης χρήσης (3 οθόνες) ---------- */
A.onboard = (el) => {
  const i = el && el.dataset && el.dataset.i ? +el.dataset.i : 0, isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const P = [
    ['👋 Καλώς ήρθες στο ' + APP_NAME, '<p>Εδώ καταγράφεις, μέσα σε λίγα δευτερόλεπτα την ημέρα, πώς ακολούθησες το διαιτολόγιό σου, το νερό και την άσκηση.</p><p>Στο επόμενο ραντεβού στέλνεις στον διαιτολόγο σου μια αναφορά, ώστε να δει την πραγματική εικόνα και να προσαρμόσει το πρόγραμμα.</p><p class="muted small">Τα δεδομένα μένουν μόνο στη συσκευή σου.</p>'],
    ['🍽️ Πώς καταγράφω', '<p>1. Στην καρτέλα <b>Σήμερα</b> διαλέγεις ποια ημέρα του διαιτολογίου ακολουθείς (π.χ. 3η).</p><p>2. Σε κάθε γεύμα πατάς τι έγινε:</p><ul class="small" style="padding-left:18px;margin:0 0 8px"><li>✓ Ακολούθησα / ⇄ Ισοδύναμο — 100%</li><li>＋ Κάτι επιπλέον — 75%</li><li>↔ Άλλη επιλογή — 50%</li><li>– Δεν το έφαγα — 0%</li></ul><p>Αν όλα έγιναν όπως το πρόγραμμα, πατάς <b>«Όλα όπως το πρόγραμμα»</b>. Γράφε με ειλικρίνεια· η αναφορά χρησιμεύει μόνο αν δείχνει την πραγματικότητα.</p>'],
    ['📲 Βάλ’ την στην αρχική οθόνη', isIOS
      ? '<p>Στο iPhone, από το <b>Safari</b>:</p><ol class="small" style="padding-left:18px"><li>Πάτα <b>Κοινοποίηση</b> (το τετράγωνο με το βέλος).</li><li>Διάλεξε <b>«Προσθήκη στην οθόνη Αφετηρίας»</b>.</li><li>Άνοιγε την εφαρμογή πάντα από το εικονίδιο.</li></ol><p class="muted small">Έτσι δεν χάνονται τα δεδομένα σου και ανοίγει σαν κανονική εφαρμογή.</p>'
      : '<p>Στο Android, από το <b>Chrome</b>:</p><ol class="small" style="padding-left:18px"><li>Πάτα το μενού <b>⋮</b> πάνω δεξιά.</li><li>Διάλεξε <b>«Εγκατάσταση εφαρμογής»</b> ή <b>«Προσθήκη στην αρχική οθόνη»</b>.</li><li>Άνοιγε την εφαρμογή πάντα από το εικονίδιο.</li></ol><p class="muted small">Έτσι ανοίγει σαν κανονική εφαρμογή και δουλεύει και χωρίς σύνδεση.</p>']
  ][i];
  openModal('<div class="dots">' + [0, 1, 2].map(j => '<span' + (j === i ? ' class="on"' : '') + '></span>').join('') + '</div><h2>' + P[0] + '</h2>' + P[1] +
    '<div class="row" style="margin-top:12px">' + (i > 0 ? '<button data-act="onboard" data-i="' + (i - 1) + '">Πίσω</button>' : '') +
    (i < 2 ? '<button class="pri grow" data-act="onboard" data-i="' + (i + 1) + '">Επόμενο</button>' : '<button class="pri grow" data-act="onboard-done">Ξεκινάμε</button>') + '</div>');
};
A['onboard-done'] = () => { S.settings.onboarded = todayKey(); save(); closeModal(); if (!S.settings.privacyAck) A.privacy(null, null, true); };

/* ---------- δέσιμο γεγονότων ---------- */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
  if (ev.target.closest('[data-stop]') && el.dataset.act === 'close-modal' && el.classList.contains('modal-bg')) return;
  const fn = A[el.dataset.act]; if (fn) fn(el, ev);
});
document.addEventListener('input', ev => { const el = ev.target.closest('[data-in]'); if (el && INPUT[el.dataset.in]) INPUT[el.dataset.in](el); });
document.addEventListener('change', ev => { const el = ev.target.closest('[data-change]'); if (el && CHANGE[el.dataset.change]) CHANGE[el.dataset.change](el); });
document.addEventListener('toggle', ev => { const d = ev.target; if (d && d.dataset && d.dataset.dt === 'cal') ui.calOpen = d.open; if (d && d.dataset && d.dataset.dt === 'nb') ui.nbOpen = d.open; }, true);
document.addEventListener('submit', ev => { const f = ev.target.closest('[data-form]'); if (!f) return; ev.preventDefault(); FORM[f.dataset.form](f); });

/* ---------- εκκίνηση ---------- */
(async function init() {
  persistOK = probeStorage();
  await Promise.all([idb.open(), new Promise(r => { if (document.readyState === 'complete') r(); else window.addEventListener('load', r, { once: true }); })]); // περιμένει να φορτωθούν όλα τα scripts
  save(); // αποθηκεύει τη μετάβαση των δεδομένων στο νέο μοντέλο
  render();
  if (!S.settings.privacyAck) { if (!S.settings.onboarded) A.onboard(); else A.privacy(null, null, true); }
  refreshStorageInfo();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0 && window.top === window.self) {
    let hadCtrl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl) { ui.updateReady = true; render(true); } hadCtrl = true; });
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }); // έλεγχος για νέα έκδοση κάθε φορά που ανοίγει
    }).catch(() => {});
  }
  let lastDay = todayKey();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && todayKey() !== lastDay) { if (ui.day === lastDay) ui.day = todayKey(); lastDay = todayKey(); render(true); }
  });
})();
