'use strict';

const CODE_KEY = 'xmas-coupon-code';
const CHOICE_KEY = 'xmas-coupon-choice';
let choiceKey = CHOICE_KEY; // one saved choice per code
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (sel) => document.querySelector(sel);

let cfg = {};
let events = [];
let fmt = {};
const state = { available: new Set(), champion: null, queue: [], round: 0, total: 0, pair: [], busy: false };

/* ---------- helpers ---------- */

// localStorage can throw (private mode, blocked storage): then nothing is remembered
const store = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } },
  remove: (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (s) => s.slice(0, 10);
const eventKey = (ev) => ev.id || ev.title;

// "2027-01-16" or "2027-01-16T19:00", read as local time
function toDate(s) {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const [hh = 0, mm = 0] = (s.split('T')[1] || '').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

function todayKey() {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

function formatWhen(s) {
  const d = toDate(s);
  return s.includes('T') ? `${fmt.day.format(d)} · ${fmt.time.format(d)}` : fmt.day.format(d);
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
  document.querySelector(`#${id} [tabindex="-1"]`)?.focus({ preventScroll: true });
}

/* ---------- start ---------- */

// a code is the name of its file in coupons/, e.g. "Mama" → coupons/mama.json
// (lowercase, because most web hosts treat MAMA.json and mama.json as different files)
const normalizeCode = (s) => s.trim().toLowerCase().replace(/\s+/g, '');

// resolves to the coupon config, or null if there is no file for this code
async function fetchCoupon(code) {
  if (!/^[a-z0-9-]{1,40}$/.test(code)) return null;
  const res = await fetch(`coupons/${code}.json`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function init() {
  // came back on the same device: skip the code screen
  const remembered = store.get(CODE_KEY);
  if (remembered) {
    try {
      const data = await fetchCoupon(remembered);
      if (data) return openCoupon(remembered, data);
    } catch (err) {
      console.error(err);
    }
    store.remove(CODE_KEY);
  }
  show('code');
}

async function redeem(e) {
  e.preventDefault();
  const error = $('#code-error');
  const code = normalizeCode($('#code-input').value);
  error.textContent = '';
  if (!code) {
    error.textContent = 'Bitte gib deinen Code ein.';
    return;
  }
  try {
    const data = await fetchCoupon(code);
    if (!data) {
      error.textContent = 'Diesen Code kenne ich leider nicht. Schau noch einmal genau hin.';
      return;
    }
    store.set(CODE_KEY, code);
    openCoupon(code, data);
  } catch (err) {
    console.error(err);
    error.textContent = 'Der Code konnte gerade nicht geprüft werden. Versuch es bitte gleich noch einmal.';
  }
}

function openCoupon(code, data) {
  cfg = data;
  choiceKey = `${CHOICE_KEY}:${code}`;

  const lang = cfg.language || 'de-DE';
  const f = (opts) => new Intl.DateTimeFormat(lang, opts);
  fmt = {
    month: f({ month: 'long', year: 'numeric' }),
    weekday: f({ weekday: 'short' }),
    full: f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    day: f({ weekday: 'short', day: 'numeric', month: 'short' }),
    time: f({ hour: '2-digit', minute: '2-digit' }),
  };

  // only upcoming dates count
  const today = todayKey();
  events = (cfg.events || [])
    .map((ev) => ({ ...ev, dates: (ev.dates || []).filter((d) => dayKey(d) >= today).sort() }))
    .filter((ev) => ev.dates.length);

  $('#to-name').textContent = cfg.to || 'dich';
  $('#intro-title').textContent = cfg.title || 'Eine Kleinigkeit für dich';
  $('#intro-message').textContent = cfg.message || '';
  $('#intro-from').textContent = cfg.from ? `— ${cfg.from}` : '';

  const gift = $('#gift');
  gift.disabled = false;
  gift.addEventListener('click', unwrap, { once: true });
  show('wrap');
}

function unwrap() {
  $('#gift').classList.add('open');
  $('#wrap').classList.add('opening');
  const saved = loadSaved();
  setTimeout(() => (saved ? showResult(saved.event, saved.avail) : show('intro')), reducedMotion ? 0 : 1000);
}

/* ---------- step 1: dates ---------- */

function renderDates() {
  const list = $('#date-list');
  list.replaceChildren();
  const days = [...new Set(events.flatMap((ev) => ev.dates.map(dayKey)))].sort();
  if (!days.length) list.append(el('p', 'lead', 'In diesem Gutschein gibt es keine anstehenden Termine.'));

  let month, grid;
  for (const key of days) {
    const d = toDate(key);
    if (key.slice(0, 7) !== month) {
      month = key.slice(0, 7);
      const group = el('fieldset', 'month');
      grid = el('div', 'days');
      group.append(el('legend', null, fmt.month.format(d)), grid);
      list.append(group);
    }
    const label = el('label', 'day');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = state.available.has(key);
    input.setAttribute('aria-label', fmt.full.format(d));
    label.classList.toggle('on', input.checked);
    input.addEventListener('change', () => {
      input.checked ? state.available.add(key) : state.available.delete(key);
      label.classList.toggle('on', input.checked);
      updateDateSummary();
    });
    label.append(input, el('span', 'wd', fmt.weekday.format(d).replace('.', '')), el('span', 'dn', d.getDate()));
    grid.append(label);
  }
  updateDateSummary();
}

function possibleEvents() {
  return events
    .map((ev) => ({ ...ev, avail: ev.dates.filter((d) => state.available.has(dayKey(d))) }))
    .filter((ev) => ev.avail.length);
}

function updateDateSummary() {
  const n = state.available.size;
  const m = possibleEvents().length;
  $('#dates-summary').textContent = n
    ? `${n} ${n === 1 ? 'Termin' : 'Termine'} ausgewählt · ${m} von ${events.length} Events möglich`
    : 'Noch nichts ausgewählt';
  $('#dates-next').disabled = n === 0;
}

/* ---------- step 2: head-to-head (winner stays on) ---------- */

function startDuel() {
  const pool = shuffle(possibleEvents());
  if (pool.length < 2) return finish(pool[0] || null);
  state.champion = pool[0];
  state.queue = pool.slice(1);
  state.round = 1;
  state.total = state.queue.length;
  renderDuel();
  show('duel');
}

function renderDuel() {
  const pair = [state.champion, state.queue[0]];
  state.pair = Math.random() < 0.5 ? pair : pair.reverse();
  $('#round').textContent = `Runde ${state.round} von ${state.total}`;
  state.pair.forEach((ev, i) => $(`#slot-${i}`).replaceChildren(card(ev, i)));
}

function card(ev, index) {
  const button = el('button', 'card');
  button.type = 'button';
  if (ev.image) {
    const img = el('img');
    img.src = ev.image;
    img.alt = '';
    button.append(img);
  }
  const body = el('span', 'card-body');
  if (ev.category) body.append(el('span', 'kicker', ev.category));
  body.append(el('span', 'title', ev.title));
  if (ev.venue) body.append(el('span', 'venue', ev.venue));
  if (ev.description) body.append(el('span', 'desc', ev.description));
  const when = el('span', 'when');
  ev.avail.forEach((d) => when.append(el('span', null, formatWhen(d))));
  body.append(when);
  button.append(body);
  button.addEventListener('click', () => pick(index));
  return button;
}

function pick(index) {
  if (state.busy) return;
  state.busy = true;
  const winner = state.pair[index];
  document.querySelectorAll('#arena .card').forEach((c, i) => c.classList.add(i === index ? 'chosen' : 'dropped'));
  setTimeout(() => {
    state.busy = false;
    state.champion = winner;
    state.queue.shift();
    state.round++;
    if (state.queue.length) renderDuel();
    else finish(winner);
  }, reducedMotion ? 0 : 550);
}

document.addEventListener('keydown', (e) => {
  if (!$('#duel').classList.contains('active')) return;
  if (e.key === 'ArrowLeft') pick(0);
  if (e.key === 'ArrowRight') pick(1);
});

/* ---------- result ---------- */

function finish(ev) {
  const avail = ev ? ev.avail : [];
  store.set(choiceKey, JSON.stringify({ id: ev ? eventKey(ev) : null, avail }));
  showResult(ev, avail);
}

function loadSaved() {
  try {
    const saved = JSON.parse(store.get(choiceKey));
    if (!saved) return null;
    if (saved.id == null) return { event: null, avail: [] };
    const ev = (cfg.events || []).find((e) => eventKey(e) === saved.id);
    return ev ? { event: ev, avail: saved.avail || [] } : null;
  } catch {
    return null;
  }
}

function showResult(ev, avail) {
  $('#r-title').textContent = ev ? ev.title : 'Lass uns gemeinsam einen Termin finden';
  $('#r-venue').textContent = ev?.venue || '';

  const dates = $('#r-dates');
  dates.replaceChildren();
  if (ev) {
    dates.append(el('span', 'label', avail.length === 1 ? 'Datum' : 'Termine, die für dich passen'));
    avail.forEach((d) => dates.append(el('span', null, formatWhen(d))));
  } else {
    dates.append(el('span', null, 'Keiner der Termine hat gepasst? Kein Problem, wir suchen uns gemeinsam einen anderen Abend aus.'));
  }

  $('#r-note').textContent = cfg.couponNote || '';
  $('#r-from').textContent = cfg.from ? `Ich freu mich schon drauf, ${cfg.from}` : '';

  const ics = $('#r-ics');
  ics.hidden = !ev;
  if (ev) {
    ics.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(buildIcs(ev, avail))}`;
    ics.download = `${eventKey(ev)}.ics`;
  }

  const mail = $('#r-mail');
  mail.hidden = !cfg.replyTo;
  if (cfg.replyTo) {
    const lines = ev
      ? [`Meine Wahl: ${ev.title}`, ev.venue || '', '', 'Termine, die für mich passen:', ...avail.map((d) => `- ${formatWhen(d)}`)]
      : ['Keiner der Termine passt mir, lass uns gemeinsam einen anderen finden.'];
    mail.href = `mailto:${cfg.replyTo}?subject=${encodeURIComponent(cfg.mailSubject || 'Mein Weihnachtsgutschein')}&body=${encodeURIComponent(lines.join('\n'))}`;
  }
  show('result');
}

/* ---------- calendar file (.ics) ---------- */

const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// RFC 5545: lines longer than 75 bytes are folded with CRLF + space
function icsFold(line) {
  const enc = new TextEncoder();
  let out = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) { out += '\r\n '; bytes = 1; }
    out += ch;
    bytes += n;
  }
  return out;
}

// local ("floating") time, so it shows at the time printed on the ticket
function icsDate(d, timed) {
  const date = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  return timed ? `${date}T${pad(d.getHours())}${pad(d.getMinutes())}00` : date;
}

// one entry per possible date; dates without a time become all-day entries, timed ones last 3 hours
function buildIcs(ev, avail) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const uidBase = String(eventKey(ev)).replace(/[^\w-]/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Weihnachtsgutschein//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const s of avail) {
    const timed = s.includes('T');
    const start = toDate(s);
    const end = timed
      ? new Date(start.getTime() + 3 * 60 * 60 * 1000)
      : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const type = timed ? '' : ';VALUE=DATE';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uidBase}-${icsDate(start, timed)}@weihnachtsgutschein`,
      `DTSTAMP:${stamp}`,
      `DTSTART${type}:${icsDate(start, timed)}`,
      `DTEND${type}:${icsDate(end, timed)}`,
      `SUMMARY:${icsText(cfg.from ? `${ev.title} (mit ${cfg.from})` : ev.title)}`,
    );
    const where = [ev.venue, ev.address].filter(Boolean).join(', ');
    if (where) lines.push(`LOCATION:${icsText(where)}`);
    const desc = [cfg.couponNote, ev.url].filter(Boolean).join('\n');
    if (desc) lines.push(`DESCRIPTION:${icsText(desc)}`);
    if (ev.url) lines.push(`URL:${ev.url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/* ---------- wiring ---------- */

$('#code-form').addEventListener('submit', redeem);
$('#change-code').addEventListener('click', () => {
  store.remove(CODE_KEY);
  location.reload();
});

$('#start').addEventListener('click', () => { renderDates(); show('dates'); });
$('#dates-next').addEventListener('click', startDuel);
$('#dates-none').addEventListener('click', () => finish(null));
$('#r-print').addEventListener('click', () => window.print());
$('#r-restart').addEventListener('click', () => {
  store.remove(choiceKey);
  state.available.clear();
  renderDates();
  show('dates');
});

init();
