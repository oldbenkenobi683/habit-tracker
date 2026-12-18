/**
 * Habit Tracker backend — Google Apps Script web app.
 *
 * Setup: open your Sheet ▸ Extensions ▸ Apps Script, paste this file,
 * change TOKEN, run setup() once, then Deploy ▸ New deployment ▸ Web app
 * (Execute as: Me, Who has access: Anyone). Copy the /exec URL into the app.
 */

const TOKEN = 'CHANGE-ME-to-a-long-random-string';

const HABITS_SHEET = 'Habits';
const LOG_SHEET = 'Log';
const HABIT_HEADERS = ['id', 'label', 'type', 'unit', 'target', 'options', 'active', 'days'];
const LOG_FIXED = ['date', 'updated'];

/** Run once from the editor to create the tabs. Safe to re-run. */
function setup() {
  const ss = spreadsheet();
  let habits = ss.getSheetByName(HABITS_SHEET);
  if (!habits) {
    habits = ss.insertSheet(HABITS_SHEET);
    habits.getRange(1, 1, 1, HABIT_HEADERS.length).setValues([HABIT_HEADERS]).setFontWeight('bold');
    // Placeholder examples — replace with your real habits.
    habits.getRange(2, 1, 3, HABIT_HEADERS.length).setValues([
      ['water', 'Water', 'number', 'glasses', 8, '', true, ''],
      ['workout', 'Worked out', 'check', '', '', '', true, 'Mon,Wed,Fri'],
      ['mood', 'Mood', 'scale', '', '', '1-5', true, ''],
    ]);
    habits.setFrozenRows(1);
  }
  let log = ss.getSheetByName(LOG_SHEET);
  if (!log) {
    log = ss.insertSheet(LOG_SHEET);
    log.getRange(1, 1, 1, LOG_FIXED.length).setValues([LOG_FIXED]).setFontWeight('bold');
    log.getRange('A:A').setNumberFormat('@'); // keep dates as plain YYYY-MM-DD text
    log.setFrozenRows(1);
  }
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.token !== TOKEN) return json({ ok: false, error: 'unauthorized' });
  try {
    switch (p.action || 'config') {
      case 'config': return json({ ok: true, habits: readHabits() });
      case 'day': return json({ ok: true, date: p.date, values: readDay(p.date) });
      default: return json({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

/** Body (sent as text/plain to avoid CORS preflight):
 *  { token, entries: [{ date: 'YYYY-MM-DD', values: { habitId: value, ... } }] } */
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'bad json' }); }
  if (body.token !== TOKEN) return json({ ok: false, error: 'unauthorized' });
  const entries = Array.isArray(body.entries) ? body.entries : [];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const saved = entries.filter(validEntry).map(upsertDay);
    return json({ ok: true, saved: saved });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- helpers ----------

function spreadsheet() {
  const ss = SpreadsheetApp.getActive();
  if (!ss) throw new Error('This script isn’t attached to a Sheet. Open your Sheet ▸ Extensions ▸ Apps Script and paste the code there.');
  return ss;
}

function readHabits() {
  const sh = spreadsheet().getSheetByName(HABITS_SHEET);
  if (!sh) throw new Error('No “Habits” tab. In Apps Script, choose setup in the dropdown and click Run.');
  if (sh.getLastRow() < 2) return [];
  const rows = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const head = rows.shift().map(h => String(h).trim().toLowerCase());
  return rows
    .map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])))
    .filter(h => h.id && String(h.active).toUpperCase() !== 'FALSE')
    .map(h => ({
      id: String(h.id).trim(),
      label: String(h.label || h.id),
      type: String(h.type || 'check').toLowerCase(),
      unit: String(h.unit || ''),
      target: h.target === '' || h.target == null ? null : Number(h.target),
      options: String(h.options || ''),
      days: String(h.days || ''), // e.g. "Mon,Wed,Fri" or "weekdays"; blank = every day
    }));
}

function logSheet() {
  const sh = spreadsheet().getSheetByName(LOG_SHEET);
  if (!sh) throw new Error('No “Log” tab. In Apps Script, choose setup in the dropdown and click Run.');
  return sh;
}

function headers(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}

function findRow(sh, date) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const dates = sh.getRange(2, 1, n, 1).getDisplayValues();
  for (let i = 0; i < n; i++) if (dates[i][0] === date) return i + 2;
  return -1;
}

function readDay(date) {
  const sh = logSheet();
  const row = findRow(sh, date);
  if (row < 0) return {};
  const head = headers(sh);
  const vals = sh.getRange(row, 1, 1, head.length).getValues()[0];
  const out = {};
  head.forEach((h, i) => { if (!LOG_FIXED.includes(h) && vals[i] !== '') out[h] = vals[i]; });
  return out;
}

function validEntry(en) {
  return en && /^\d{4}-\d{2}-\d{2}$/.test(en.date) && en.values && typeof en.values === 'object';
}

function upsertDay(en) {
  const sh = logSheet();
  let head = headers(sh);
  // Add a column for any habit id we haven't seen yet.
  const missing = Object.keys(en.values).filter(k => !head.includes(k));
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    head = head.concat(missing);
  }
  let row = findRow(sh, en.date);
  const existing = row > 0
    ? sh.getRange(row, 1, 1, head.length).getValues()[0]
    : new Array(head.length).fill('');
  if (row < 0) row = sh.getLastRow() + 1;
  const out = head.map((h, i) => {
    if (h === 'date') return en.date;
    if (h === 'updated') return new Date();
    if (h in en.values) return en.values[h] === null ? '' : en.values[h];
    return existing[i];
  });
  sh.getRange(row, 1).setNumberFormat('@');
  sh.getRange(row, 1, 1, head.length).setValues([out]);
  return en.date;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
