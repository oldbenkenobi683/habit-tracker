# Project notes for Claude

Personal habit tracker for Android. The owner is not a developer, so explain steps plainly.

## How it works
- `docs/`: the app itself, a plain HTML/JS PWA with no build step. It's served by GitHub Pages
  from the `main` branch's `/docs` folder at https://oldbenkenobi683.github.io/habit-tracker/
  and installed on the owner's phone from Chrome.
- `apps-script/Code.gs`: the backend. The owner pastes it into their Google Sheet
  (Extensions ▸ Apps Script) and deploys it as a web app with Execute as: Me and
  Who has access: Anyone. The app calls the `/exec` URL with a shared `TOKEN`.
  The URL and token live only in the phone's localStorage and never in this repo.
- Sheet tabs: **Habits** (the config that drives the UI: id, label, type, unit, target,
  options, active, days) and **Log** (one row per day, one column per habit id).
- Habit types: check, number, scale, choice, text, time.
- More detail is in ARCHITECTURE.md and README.md.

## When changing things
- After changing anything in `docs/`, bump `VERSION` in `docs/sw.js` and the
  "App version N" label in `docs/index.html`. The owner checks the version in ⚙ to confirm
  their phone has the update.
- Changes to `Code.gs` reach the owner only when they paste the new code into Apps Script
  and deploy it (Deploy ▸ Manage deployments ▸ ✎ ▸ New version). Say so whenever it changes,
  and remind them to keep their own TOKEN value.
- Pushing to `main` publishes the app within about a minute.
- Test UI changes with Playwright against a local server, using a mocked script URL.

## Status
- Setup is done (Dec 2026): Sheet connected, app working on the phone with the 3 example habits.
- Dec 18 2026: added a `days` column (per-weekday checklist) and a done count. App version 4.
  Owner's habits being added: shower, read30 (read 30+ min), laundry (number, loads), outside.
  The owner wants this to grow into a daily checklist app.
