# Habit Tracker — Architecture

## Goals
- Runs on Android with its own home-screen icon. No Play Store needed.
- Logs habits quickly: open the app, tap, save.
- Every entry ends up in a Google Sheet you own.
- Works offline: entries are queued and sent when you're back online.
- You change *what* you track in the Sheet, not in code.

## The pieces

```
 ┌──────────────────────────┐        HTTPS (JSON)        ┌─────────────────────────┐
 │  Android phone           │  ───────────────────────▶  │  Google Apps Script     │
 │  PWA (installed app)     │   GET  ?action=config      │  "web app" (Code.gs)    │
 │                          │   GET  ?action=day&date=   │  bound to your Sheet    │
 │  • index.html / app.js   │   POST {entries:[...]}     │                         │
 │  • localStorage queue    │  ◀───────────────────────  │  runs as YOU, so no     │
 │  • service worker cache  │        {ok, ...}           │  OAuth setup in the app │
 └──────────────────────────┘                            └───────────┬─────────────┘
          ▲ hosted free on GitHub Pages                              │ SpreadsheetApp
          │ (or any static host)                                     ▼
                                                         ┌─────────────────────────┐
                                                         │  Google Sheet           │
                                                         │  • Habits tab (config)  │
                                                         │  • Log tab  (data)      │
                                                         └─────────────────────────┘
```

### 1. Front end: a Progressive Web App (PWA)
Plain HTML, CSS and JavaScript, with no build step and no framework. Chrome on Android
can **install** it ("Add to Home screen" / "Install app"). Once installed it opens
full-screen with its own icon, like a native app.

*Why not a native APK?* A native app would need the Android SDK, the Google Sign-In/OAuth
console setup, SHA-1 key registration and signing. All of that just to write rows to a Sheet. A
PWA does the same job and updates instantly whenever you change the code. If you later want a real
`.apk` file, this same code can be wrapped with Capacitor or a Trusted Web Activity
(Bubblewrap), so nothing is wasted.

### 2. Back end: Google Apps Script web app
A short script (`apps-script/Code.gs`) attached to your Sheet and deployed as a
web app that is **executed as you**. Your phone never handles Google credentials: it only
knows a secret URL plus a shared token. The script:
- `GET action=config`: returns the habit definitions from the **Habits** tab
- `GET action=day&date=YYYY-MM-DD`: returns what's already logged for that day
- `POST`: upserts one or more day entries into the **Log** tab, using a lock so
  simultaneous writes are safe

### 3. Storage: the Google Sheet
**Habits tab**: one row per habit. This is the schema the app renders.

| id | label | type | unit | target | options | active | days |
|----|-------|------|------|--------|---------|--------|------|
| water | Water | number | glasses | 8 | | TRUE | |
| workout | Worked out | check | | | | TRUE | Mon,Wed,Fri |
| mood | Mood | scale | | | 1-5 | TRUE | |

`days` limits which weekdays a habit appears on (blank = every day; also `weekdays`, `weekends`).
The app filters by the selected date's weekday and shows a done count; a `number` with a
target counts as done once it reaches the target.

Supported `type`s:
- `check`: yes/no
- `number`: numeric value with a unit; `target` is optional
- `scale`: a 1–N rating (`options` like `1-5`)
- `choice`: one of a list (`options` like `Gym,Run,Yoga`)
- `text`: a free note
- `time`: a time of day (HH:MM)

**Log tab**: one row per day, one column per habit id (wide format, easy to chart):

| date | updated | water | workout | mood | ... |
|------|---------|-------|---------|------|-----|

The script adds new columns automatically when you add a habit, so old data is never moved.
Re-saving a day overwrites that day's row instead of duplicating it.

## Data flow
1. When the app opens it loads cached habit config right away, then refreshes it from `?action=config`.
2. You pick a date (today by default) and the app pulls that day's existing values.
3. **Save** puts `{date, values}` into a local queue, which is persisted in localStorage.
4. The queue is flushed to the script: right away, on the `online` event, and at app start.
   Entries for the same date are merged, so the newest value wins.
5. A status pill shows `Synced` or `N pending`.

## Security
- The web app URL is unguessable, and every request must also include a `TOKEN` that
  you set in `Code.gs`. Requests with a wrong token are rejected.
- The script can reach only the Sheet it's bound to.
- The URL and token are stored only on your phone (localStorage). They are never in the
  hosted code, so the GitHub repo can be public.

## Files
```
habit-tracker/
├── ARCHITECTURE.md        ← this file
├── README.md              ← step-by-step setup
├── apps-script/Code.gs    ← paste into Extensions ▸ Apps Script
└── docs/                  ← static PWA; GitHub Pages serves this folder
    ├── index.html
    ├── app.js
    ├── styles.css
    ├── sw.js              ← offline cache
    ├── manifest.webmanifest
    └── icon-192.png, icon-512.png
```

## Next step: your fields
Tell me the habits you want to track: their names, and whether each is a yes/no, a number
(with what unit or target), a rating, and so on. I'll set them up as the starting rows of
the Habits tab and adjust the UI if any need a special input.
