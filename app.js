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
let S = load();
const ui = { tab: 'today', day: todayKey(), wType: '', repFrom: '', repTo: '', installDismissed: false, calMode: 'week', calAnchor: null, statRange: 14 };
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
  const P = planFor(k), N = P ? P.days.length : 7, cur = dayPd(k);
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
  h += scoreCard(k) + calendarCard(k);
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
  const today = todayKey(), pd = dayPd(today), TP = planFor(today);
  let h = '<h1>Πρόγραμμα</h1>';
  h += '<div class="card"><h2>Αρχείο προγράμματος</h2>';
  if (!files.length) h += '<p class="muted">Δεν υπάρχει ακόμη αρχείο. Όταν ο διαιτολόγος σου στείλει το αρχείο του προγράμματος, εισήγαγέ το εδώ.</p>';
  files.slice().sort((a, b) => (b.src === 'office') - (a.src === 'office') || b.added.localeCompare(a.added)).forEach(f => h += fileRow(f));
  h += '<label class="btn pri full" style="margin-top:10px">⬆ Εισαγωγή νέου αρχείου<input class="hidden-input" type="file" accept=".json,application/json" data-change="import-pkg"></label>' +
    '<label class="btn full" style="margin-top:8px">＋ Επισύναψη PDF ή φωτογραφίας<input class="hidden-input" type="file" accept="application/pdf,image/*" multiple data-change="add-file" data-kind="diet"></label></div>';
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
/* Διαιτολόγια παλαιότερα από αυτό που ισχύει σήμερα και δεν έχουν ήδη διαγραφεί */
function oldPlans() {
  const cur = planFor(todayKey()); if (!cur) return [];
  const arr = planListOf(S.plans), i = arr.indexOf(cur);
  return arr.slice(0, Math.max(0, i)).filter(p => !p.archived && p !== S.plan);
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
  h += hydrationStatsCard();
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
  const myBody = S.files.filter(f => f.kind === 'body' && f.src !== 'office').sort((a, b) => b.added.localeCompare(a.added));
  h += '<div class="card"><h2>Τα αρχεία ανάλυσης σύστασης σώματος</h2><p class="muted small">Επισύναψε εδώ το PDF (ή φωτογραφία) της ανάλυσης σύστασης σώματος που σου έδωσε ο διαιτολόγος. Μένει μόνο σε αυτή τη συσκευή.</p>' +
    (myBody.length ? myBody.map(fileRow).join('') : '<p class="muted">Δεν έχεις επισυνάψει ακόμη αρχείο.</p>') +
    '<label class="btn full" style="margin-top:8px">＋ Επισύναψη PDF ανάλυσης<input class="hidden-input" type="file" accept="application/pdf,image/*" multiple data-change="add-file" data-kind="body"></label></div>';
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
      '<button class="pri full" data-act="ics">📅 Προσθήκη στο ημερολόγιο</button>' +
      '<p class="muted small" style="margin:6px 0 0">Η υπενθύμιση θα είναι <b>' + (al.early ? 'στις 20:00 την προηγούμενη ημέρα' : 'στις 09:00 την ίδια ημέρα') + '</b>. Έλεγξε την ειδοποίηση στο ημερολόγιό σου, γιατί ορισμένα ημερολόγια (π.χ. Google Calendar) μπορεί να την αγνοήσουν ή να την αλλάξουν.</p>';
  }
  h += '<form data-form="appt"><label for="ad">Ημερομηνία και ώρα (ώρα Ελλάδας)</label><input type="datetime-local" id="ad" value="' + esc(a.dt || '') + '" required>' +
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
  h += '<p class="muted small" style="text-align:center">Δεν γίνεται αποστολή δεδομένων πουθενά χωρίς δική σου ενέργεια. Η εφαρμογή δεν αντικαθιστά την ιατρική ή διατροφική συμβουλή. <button class="link" data-act="privacy">Ενημέρωση απορρήτου</button></p>';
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
  if (ui.tab === 'appt') refreshStorageInfo();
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
    if (!await confirmBox('Να διαγραφεί το αρχείο από αυτή τη συσκευή;', 'Διαγραφή')) return;
    const id = el.dataset.id; S.files = S.files.filter(f => f.id !== id); S.body.forEach(b => { if (b.fileId === id) b.fileId = null; });
    await idb.del(id); save(); render(true);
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
  async 'add-file'(el) {
    const kind = el.dataset.kind; let n = 0;
    for (const file of el.files) {
      if (file.size > 25 * 1024 * 1024) { toast('Το «' + file.name + '» είναι πολύ μεγάλο (πάνω από 25 MB)'); continue; }
      const id = uid(); await idb.put(id, file);
      S.files.push({ id, kind, name: file.name, type: file.type || 'application/octet-stream', size: file.size, added: todayKey() }); n++;
    }
    el.value = ''; if (n) { save(); askPersist(); toast(n === 1 ? 'Το αρχείο προστέθηκε' : n + ' αρχεία προστέθηκαν'); render(true); }
  },
  'import-pkg'(el) { importPkgFile(el); },
  'import'(el) { restoreFile(el); }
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
  await Promise.all([idb.open(), new Promise(r => { if (document.readyState === 'complete') r(); else window.addEventListener('load', r, { once: true }); })]); // περιμένει να φορτωθούν όλα τα scripts
  save(); // αποθηκεύει τη μετάβαση των δεδομένων στο νέο μοντέλο
  render();
  if (!S.settings.privacyAck) A.privacy(null, null, true);
  refreshStorageInfo();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0 && window.top === window.self) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let lastDay = todayKey();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && todayKey() !== lastDay) { if (ui.day === lastDay) ui.day = todayKey(); lastDay = todayKey(); render(true); }
  });
})();
