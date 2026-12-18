'use strict';

// ---------- local storage ----------
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const cfg = () => store.get('cfg', { url: '', token: '' });

// ---------- API (Apps Script web app) ----------
// Turns every way a call to the script can fail into a message a person can act on.
async function call(url, opts) {
  let res;
  try { res = await fetch(url, { redirect: 'follow', ...opts }); }
  catch {
    if (!navigator.onLine) throw new Error('You are offline');
    // Blocked responses (usually a Google sign-in page) surface as a network error.
    throw new Error("Can't reach your script. In Apps Script ▸ Deploy ▸ Manage deployments, check “Who has access” is Anyone, and that the URL in ⚙ ends in /exec.");
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); }
  catch {
    const page = new DOMParser().parseFromString(text, 'text/html').body?.innerText || text;
    const msg = page.replace(/\s+/g, ' ').trim().slice(0, 220);
    throw new Error(/sign in|accounts\.google/i.test(text)
      ? 'Google asked for sign-in. Set the deployment’s “Who has access” to Anyone.'
      : `Script error: ${msg || 'HTTP ' + res.status}`);
  }
  if (!data.ok) {
    if (data.error === 'unauthorized') throw new Error('Token doesn’t match TOKEN in Code.gs. Check ⚙ (if you changed Code.gs, deploy a New version).');
    throw new Error(data.error || 'request failed');
  }
  return data;
}
function apiGet(params) {
  const { url, token } = cfg();
  return call(`${url}?${new URLSearchParams({ ...params, token })}`);
}
function apiPost(body) {
  const { url, token } = cfg();
  // text/plain keeps this a "simple" request, so no CORS preflight (Apps Script can't answer one).
  return call(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, token }),
  });
}

// Last connection problem, shown on screen until a call succeeds.
let lastError = '';
function setError(msg) {
  lastError = msg || '';
  const box = $('#error');
  box.textContent = lastError; box.hidden = !lastError;
  renderStatus();
}

// ---------- offline queue ----------
// queue: { [date]: { values } }; one item per date, newer edits merged in.
function enqueue(date, values) {
  const q = store.get('queue', {});
  q[date] = { values: { ...(q[date]?.values || {}), ...values } };
  store.set('queue', q);
  renderStatus();
}
let flushing = false;
async function flush() {
  const q = store.get('queue', {});
  const dates = Object.keys(q);
  if (!dates.length || flushing || !cfg().url || !navigator.onLine) return renderStatus();
  flushing = true;
  try {
    const entries = dates.map(date => ({ date, values: q[date].values }));
    const { saved } = await apiPost({ entries });
    const latest = store.get('queue', {});
    // Only drop entries that weren't edited again while the request was in flight.
    for (const d of saved) if (JSON.stringify(latest[d]) === JSON.stringify(q[d])) delete latest[d];
    store.set('queue', latest);
    setError('');
  } catch (e) {
    console.warn('sync failed', e);
    setError(e.message);
  } finally {
    flushing = false;
    renderStatus();
  }
}

// ---------- UI state ----------
const $ = s => document.querySelector(s);
let habits = store.get('habits', []);
let values = {};      // current form values for the selected day
let dirty = new Set(); // habit ids changed by the user since the day was loaded

const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toISO(new Date());

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2500);
}

function renderStatus() {
  const n = Object.keys(store.get('queue', {})).length;
  const el = $('#status');
  if (!cfg().url) { el.textContent = 'Not connected'; el.className = 'pill'; }
  else if (lastError && navigator.onLine) { el.textContent = 'Error'; el.className = 'pill error'; }
  else if (n) { el.textContent = `${n} pending`; el.className = 'pill pending'; }
  else { el.textContent = navigator.onLine ? 'Synced' : 'Offline'; el.className = 'pill ok'; }
}

function setVal(id, v) { values[id] = v; dirty.add(id); renderProgress(habitsForDay($('#date').value)); }

function parseScale(opt) {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(opt.trim());
  const [lo, hi] = m ? [+m[1], +m[2]] : [1, 5];
  return Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
}

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}

function chips(h, opts) {
  const wrap = el('div', { class: 'chips' });
  const draw = () => wrap.querySelectorAll('button').forEach(b =>
    b.setAttribute('aria-pressed', String(String(values[h.id] ?? '') === b.dataset.v)));
  for (const o of opts) {
    wrap.append(el('button', { type: 'button', 'data-v': o, onclick: () => {
      setVal(h.id, String(values[h.id] ?? '') === o ? null : (h.type === 'scale' ? +o : o)); draw();
    } }, o));
  }
  draw();
  return wrap;
}

function renderHabit(h) {
  const meta = [h.unit, h.target != null && !Number.isNaN(h.target) ? `target ${h.target}` : ''].filter(Boolean).join(' · ');
  const head = el('div', { class: 'top' }, el('span', { class: 'name' }, h.label), el('span', { class: 'meta' }, meta));
  const v = values[h.id];

  if (h.type === 'check') {
    const on = v === true || String(v).toUpperCase() === 'TRUE';
    const tg = el('button', { type: 'button', class: 'toggle', 'aria-pressed': String(on), 'aria-label': h.label });
    tg.onclick = () => { const nv = tg.getAttribute('aria-pressed') !== 'true'; tg.setAttribute('aria-pressed', String(nv)); setVal(h.id, nv); };
    return el('div', { class: 'habit check' }, head, tg);
  }

  let ctrl;
  switch (h.type) {
    case 'number': {
      const inp = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: v ?? '' });
      inp.oninput = () => setVal(h.id, inp.value === '' ? null : Number(inp.value));
      const bump = d => { const n = (Number(inp.value) || 0) + d; inp.value = Math.max(0, n); setVal(h.id, Number(inp.value)); };
      ctrl = el('div', { class: 'stepper' },
        el('button', { type: 'button', onclick: () => bump(-1), 'aria-label': 'decrease' }, '−'), inp,
        el('button', { type: 'button', onclick: () => bump(1), 'aria-label': 'increase' }, '+'));
      break;
    }
    case 'scale': ctrl = chips(h, parseScale(h.options || '1-5')); break;
    case 'choice': ctrl = chips(h, h.options.split(',').map(s => s.trim()).filter(Boolean)); break;
    case 'time': {
      const inp = el('input', { type: 'time', value: v ?? '' });
      inp.oninput = () => setVal(h.id, inp.value || null);
      ctrl = inp; break;
    }
    default: { // text
      const ta = el('textarea', { placeholder: 'Note…' }); ta.value = v ?? '';
      ta.oninput = () => setVal(h.id, ta.value || null);
      ctrl = ta;
    }
  }
  return el('div', { class: 'habit' }, head, el('div', { class: 'ctrl' }, ctrl));
}

// ---------- days of the week ----------
// A habit's `days` cell picks which weekdays it shows on, e.g. "Mon,Wed,Fri", "weekdays",
// "weekends", "Sat Sun". Blank (or "daily") means every day. 0 = Sunday … 6 = Saturday.
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function parseDays(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t || t === 'daily' || t === 'every day' || t === 'everyday' || t === 'all') return null;
  const set = new Set();
  for (const w of t.split(/[\s,;/]+/).filter(Boolean)) {
    if (w.startsWith('weekday')) [1, 2, 3, 4, 5].forEach(d => set.add(d));
    else if (w.startsWith('weekend')) [0, 6].forEach(d => set.add(d));
    else {
      const i = DAY_NAMES.indexOf(w.slice(0, 3));
      if (i >= 0) set.add(i);
    }
  }
  return set.size ? set : null; // unreadable text: show every day rather than hide the habit
}
function weekday(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}
const hasValue = v => v !== undefined && v !== null && v !== '';
// Habits for the selected date. A habit that's off that day still shows if something was logged for it.
function habitsForDay(date) {
  const wd = weekday(date);
  return habits.filter(h => { const s = parseDays(h.days); return !s || s.has(wd) || hasValue(values[h.id]); });
}

function isDone(h, v) {
  if (h.type === 'check') return v === true || String(v).toUpperCase() === 'TRUE';
  if (!hasValue(v)) return false;
  if (h.type === 'number' && h.target != null && !Number.isNaN(h.target)) return Number(v) >= h.target;
  return true;
}
function renderProgress(list) {
  const done = list.filter(h => isDone(h, values[h.id])).length;
  const p = $('#progress');
  const day = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday($('#date').value || today())];
  p.hidden = !list.length;
  p.textContent = `${day} · ` + (done === list.length ? `all ${list.length} done ✓` : `${done} of ${list.length} done`);
  p.classList.toggle('all', done === list.length && list.length > 0);
}

function render() {
  const list = habitsForDay($('#date').value || today());
  $('#habitForm').replaceChildren(...list.map(renderHabit));
  $('#empty').hidden = habits.length > 0;
  $('#noneToday').hidden = !(habits.length && !list.length);
  renderProgress(list);
}

// ---------- loading ----------
async function loadHabits() {
  if (!cfg().url) return;
  try {
    habits = (await apiGet({ action: 'config' })).habits;
    store.set('habits', habits);
    setError('');
    render();
  } catch (e) { setError(e.message); console.warn(e); }
}

async function loadDay(date) {
  dirty = new Set();
  const pending = store.get('queue', {})[date]?.values || {};
  values = { ...pending };
  render();
  if (!cfg().url || !navigator.onLine) return;
  try {
    const remote = (await apiGet({ action: 'day', date })).values;
    if ($('#date').value !== date) return; // user moved on
    // Keep anything the user typed or that's still queued; fill the rest from the Sheet.
    const local = Object.fromEntries([...dirty].map(k => [k, values[k]]));
    values = { ...remote, ...store.get('queue', {})[date]?.values, ...local };
    render();
  } catch (e) { console.warn(e); }
}

function shiftDay(n) {
  const [y, m, d] = $('#date').value.split('-').map(Number);
  $('#date').value = toISO(new Date(y, m - 1, d + n));
  loadDay($('#date').value);
}

async function save() {
  if (!cfg().url) return openSettings();
  if (!dirty.size) return toast('Nothing changed');
  const date = $('#date').value;
  enqueue(date, Object.fromEntries([...dirty].map(k => [k, values[k] ?? null])));
  dirty = new Set();
  await flush();
  const left = Object.keys(store.get('queue', {})).length;
  toast(!left ? 'Saved to Sheet ✓' : lastError && navigator.onLine ? 'Saved on phone — not synced (see error)' : 'Saved — will sync when online');
}

// ---------- settings ----------
function openSettings() {
  $('#cfgUrl').value = cfg().url; $('#cfgToken').value = cfg().token;
  $('#settings').showModal();
}
$('#settings').addEventListener('close', async () => {
  if ($('#settings').returnValue !== 'save') return;
  // Accept a pasted URL with extra bits (e.g. ?token=…) by keeping only …/exec.
  const url = $('#cfgUrl').value.trim().replace(/[?#].*$/, '');
  store.set('cfg', { url, token: $('#cfgToken').value.trim() });
  setError(/\/exec$/.test(url) ? '' : 'That URL should end in /exec. Copy the Web app URL from Deploy ▸ Manage deployments.');
  renderStatus();
  await loadHabits();
  await loadDay($('#date').value);
  flush();
});

// ---------- wire up ----------
$('#settingsBtn').onclick = openSettings;
$('#saveBtn').onclick = save;
$('#refreshBtn').onclick = async () => { await loadHabits(); await loadDay($('#date').value); flush(); };
$('#prevDay').onclick = () => shiftDay(-1);
$('#nextDay').onclick = () => shiftDay(1);
$('#date').onchange = () => loadDay($('#date').value);
window.addEventListener('online', flush);
window.addEventListener('offline', renderStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });

$('#date').value = today();
render();
renderStatus();
if (!cfg().url) openSettings();
else { loadHabits().then(() => loadDay($('#date').value)); flush(); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
