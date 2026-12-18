# Habit Tracker (Android + Google Sheets)

See `ARCHITECTURE.md` for how it works. Setup takes about 10 minutes.

## 1. Create the Sheet + backend
1. Create a new Google Sheet (e.g. "Habit Log").
2. **Extensions ▸ Apps Script**. Delete the sample code and paste in `apps-script/Code.gs`.
3. Change `TOKEN` at the top to a long random string, and save.
4. Choose `setup` in the function dropdown and click **Run**. Approve the permission prompt;
   it asks for access to *this* spreadsheet. This creates the **Habits** and **Log** tabs.
5. **Deploy ▸ New deployment ▸ ⚙ Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (the token still protects it)
   - Click **Deploy** and copy the URL that ends in `/exec`.

> If you edit `Code.gs` later: **Deploy ▸ Manage deployments ▸ ✎ ▸ Version: New version**.
> That keeps the same URL.

## 2. Host the app (free, GitHub Pages)
1. The repo must be **Public**: GitHub's free plan only hosts Pages from public repos.
   That's safe, because the code holds no secrets. Your script URL and token live only on your phone.
   (Repo **Settings ▸ General ▸ Danger Zone ▸ Change visibility**.)
2. Repo **Settings ▸ Pages**. Under *Build and deployment*, pick Source: **Deploy from a branch**,
   Branch: **main**, folder: **/docs**, then click **Save**.
3. After about a minute, your app is at `https://<username>.github.io/habit-tracker/`.

## 3. Install on Android
1. Open that URL in **Chrome** on your phone.
2. Paste the `/exec` URL and your token into the setup dialog.
3. Chrome menu ⋮ ▸ **Install app** (or **Add to Home screen**).

## Changing what you track
Edit the **Habits** tab. No code changes or redeploy are needed. In the app, tap ⟳.

| column | meaning |
|---|---|
| id | short key, which becomes the column name in Log (e.g. `water`). Don't rename it once you're using it. |
| label | what the app shows |
| type | `check`, `number`, `scale`, `choice`, `text`, `time` |
| unit / target | optional, shown next to number habits |
| options | `1-5` for scale, `Gym,Run,Yoga` for choice |
| active | `FALSE` hides the habit (its data stays) |
| days | which days it shows up: blank = every day, or e.g. `Mon,Wed,Fri`, `weekdays`, `weekends`, `Sat Sun` |

The app shows only the items scheduled for the selected day, with a "2 of 5 done" count at the top.
(An item that's off that day still appears if something was already logged for it.)
