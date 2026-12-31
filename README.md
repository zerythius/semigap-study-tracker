# Semigap Study Tracker

[Try the interactive demo](https://semigap.vercel.app/?demo=1) · [Open your own tracker](https://semigap.vercel.app)

An Indonesian-language study planner for students balancing university coursework with UTBK preparation. Start a focus session, log a topic, then see how much time is left in your weekly goal. Sign in or choose **Daftar** to create a Semigap account. Try the demo without an account.

![Desktop demo with a UTBK countdown, weekly progress and a 12-week study heatmap](docs/images/dashboard.jpg)

## From a study session to a weekly goal

<img align="right" width="190" src="docs/images/focus.jpg" alt="Mobile Pomodoro timer with 16 minutes and 42 seconds remaining">

- **Focus** with a Pomodoro timer or stopwatch. Pause, navigate between pages or refresh without losing your place. Finished sessions appear in the log.
- **Review** a 7-day or 30-day trend and explore time by category with interactive charts.
- **Correct** a session, search notes, filter by date and category or undo a deletion.
- **Plan** a weekly target and adjust your time zone, week start and focus intervals.

All screenshots use sample study records. New profiles start with an empty log. Choose **Coba demo interaktif** or append `?demo=1` to explore sample sessions. Changes stay in memory until you reload or leave the demo. Imports and exports are unavailable in demo mode.

<br clear="right">

## UTBK countdown and study patterns

[Desktop dashboard](docs/images/dashboard.jpg) · [Mobile dashboard](docs/images/analytics-mobile.jpg)

The countdown starts with **20 April 2027**, the first day of the [official UTBK-SNBT exam window](https://snpmb.id/jadwal-penting). Use the calendar button on **Ringkasan** to choose the date on your exam card (20–29 April). Select **Hari pertama (otomatis)** to reset. The counter uses calendar days in your study time zone. It switches to a status message on and after the exam day.

The optional exam date travels with your settings in backups and account sync. Existing v2 backups still load. Update all devices before saving a personal date because older clients validate settings strictly.

After logging your first session, scroll to **Pola belajar**. Tap a cell or bar, or use Tab and the arrow keys to explore.

- **Kalender belajar** shows the current week and 11 previous weeks. Any logged session counts as activity. Color intensity increases at 30, 60 and 120 minutes. A streak still requires at least one minute per day.
- **Tren bulanan** includes five full calendar months and the current month through today. Both charts use recorded session dates and include manual entries.
- **Durasi menurut jam mulai** groups the last 30 days by start hour in your study time zone. Each session contributes its entire duration to one hour. Untimed entries are excluded from this chart. This measures when you start studying, without estimating how effectively you learn.

## Study schedules and Google Calendar

Open **Jadwal** and select a day or use the arrow keys. Choose **Tambah jadwal** to set the topic, category, start time, duration, reminder and optional end date. Select **Semua** to manage entire series, including past ones.

- Plan once, daily, weekly, monthly or yearly. The end date is inclusive. Missing dates and skipped daylight-saving times are omitted. Changing the app time zone keeps the local clock time.
- Plans stay separate from completed study time. Use the timer or log a session to update progress.
- Reminders appear inside the open app. A sleeping browser can delay or miss them. For reminders when the app is closed, configure notifications in your calendar.
- In personal mode, choose **Google Calendar** on a schedule to open a prefilled Google event. The link shares the subject and timing with Google when opened. Check recurrence and set notifications before saving. Alternatively, download the .ics file with recurrence and alarm details and import it into a compatible calendar. Calendar clients can apply their own alert defaults.
- Export is one-way. Editing or deleting a plan does not change previous calendar copies. No Google sign-in or API key is needed in Semigap. Demo mode disables export and reminders.

Older v2 backups load with an empty schedule. New JSON exports include schedules. Back up before importing, since import replaces the active dataset.

## Install and study offline · v2.5.0

Open Semigap online first. Use **Pasang Semigap** on the welcome page or under **Pengaturan → Aplikasi Semigap**. If the browser does not offer an install prompt, open **Cara memasang Semigap** for the Chrome and Safari steps. The operating system controls launch screens and shortcut availability.

Wait for **Siap digunakan offline** before disconnecting. If the account service is unreachable, select **Gunakan data lokal tanpa sinkronisasi**. This opens the device log. An existing cloud session needs connectivity to save changes. Reload after reconnecting to return to the normal account check. Offline edits are never uploaded automatically. Download a JSON backup before clearing site data.

Next.js generates the versioned worker immediately after compilation. On installation it checks the public shell marker on five static HTML pages and caches them with the public build assets, icons, manifest and dashboard illustration. Production requests omit credentials. Protected previews use same-origin credentials for Vercel access. Navigations try the network first. Account requests, API responses and Next router payloads are never written to Cache Storage. **Nanti** defers an available update, while **Perbarui aplikasi** activates it and reloads this tab. Save open drafts first.

Run `npm run build` to generate `public/sw.js` before `npm start`. The worker is disabled during development. CI runs `python tests/pwa_browser.py` against the local production server and disposable Worker. The test briefly replaces the generated worker to exercise a second version, then restores it.

## Accounts

The dashboard greets you in your study time zone. Daily guidance splits the remaining weekly target at the start of each day across the days left, then deducts today’s sessions and rounds up to whole minutes. Adjust your nickname and avatar color under **Pengaturan → Ubah profil**.

A signed-out visit opens the login form. A valid session opens the requested dashboard page. After logout, the form returns. If this browser has a local log, choose **Buka data lokal di perangkat ini** to use it for this visit. These records stay on this browser. The public beta uses the existing Worker and D1. Clerk accounts created in the private preview are separate.

On the public beta, select **Daftar → Buat akun**. Existing users can sign in with their Semigap username and password. Choose a username and save the password in a password manager. Store the recovery code shown after registration in a password manager. If issuance fails or you lose the code, use **Pengaturan → Buat kode pemulihan** while signed in. Generating another code invalidates the previous one. Sign in on a second device with the same username and password.

- The form checks username format as you type. The server checks availability when you submit. The strength indicator runs locally and provides a rough estimate. Passwords still require 8–128 characters.
- Set a nickname, weekly hours and UTBK date together or choose **Lewati**. To copy an existing device log, skip setup and copy it before editing the account. Edit your nickname in **Pengaturan → Ubah nama**. Your username remains unchanged.
- Nicknames are optional in v2 snapshots and travel in sync and JSON exports. Update older clients before using this field. Older strict validators can reject newer backups. Recovery codes and passwords are excluded.
- **Lupa kata sandi?** accepts your username, recovery code and a new password. Codes expire after 365 days or upon replacement. Reset signs out every device. Sign in again and generate a new code. Keep this offline code even if you also verify a recovery email.
- **Verifikasi email** is optional and only appears when delivery is enabled. Enter your current password, then confirm the 12-character code in the same signed-in browser within 15 minutes. A new address replaces the old one only after confirmation. Choose **Lepas email** to remove it.
- **Pulihkan lewat email** requests a code for your username and verified address. Use the most recent code and choose a new password. Reset revokes all sessions, email codes and the offline recovery code. Sign in again and generate a fresh offline code. Without a working recovery method there is no reset.
- **Hapus akun** requires the current password and exact username. Export a backup first. Deletion removes the cloud account, its sessions, recovery code and study snapshot from the active database. Local records and exported files remain.
- New accounts start empty. To copy this browser’s records, select **Salin data lokal**, review the counts, and confirm before editing the account. Finish or cancel any local timer first. The original stays on this device.
- **Keluar** returns to this browser’s records. Use a private browser profile on shared devices. Local records remain visible to anyone using that browser profile.
- Changes need a connection. The app checks for updates every 30 seconds while visible, on tab return and when you select **Perbarui**. If another device has saved a newer version, review it and retry your edit. Pending edits are not queued offline.
- The demo skips the account API. Local mode works without server credentials. Keep test data in the preview environment. Preview accounts do not carry over to production.

See [Cloud setup and tests](cloudflare/README.md) for the D1 schema, Worker and local test fixture.

## Service health and recovery

The public `GET /api/health` endpoint reports `ok`, `local` or `unavailable`. The scheduled production check expects `ok`. See the [operations guide](docs/operations.md) for retries, log events, incident triage and rollback. Production uses offline recovery codes. Email delivery remains disabled.

## Run locally

Use Node.js 24 and npm. The setup selects the web branch if main still contains only the CLI.

```sh
git clone https://github.com/zerythius/semigap-study-tracker.git
cd semigap-study-tracker
test -f package.json || git switch feat/web-v2
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build run `npm run build` followed by `npm start`. On Vercel select Next.js and use the repository root with the checked-in build command. For other hosts set `SITE_URL` to the public origin before building so social previews use the correct URL.

## Architecture

Next.js App Router and TypeScript power five pages and a server API. Tailwind CSS styles the shared shell. The dashboard loads Recharts when a period has data.

```mermaid
flowchart TD
  A["src/app · Dashboard, Focus, Schedule, Sessions, Settings"] --> B["src/features · UI and user actions"]
  B --> C["src/providers · Shared study state"]
  C --> D["src/storage · StudyRepository"]
  D --> E["Browser localStorage"]
  D --> F["src/domain · Zod validation and types"]
  D --> G["CloudRepository"] --> H["Next.js API"] --> I["Worker"] --> J["D1"]
  D --> K["In-memory demo"]
```

**Back up before changing devices or domains.** In local mode each browser profile and origin has its own data. Clearing site storage removes the log. Export JSON in Settings before moving from a preview to production, then import it on the new domain. Keep backups private because they include notes.

## Python CLI

The original CLI remains available with `python src/main.py` from the repository root. It keeps its own JSON file. Use Settings to import a copy into the web app.

### Web data layer

Run `npm test` for the Vitest suite. TypeScript types come from Zod in
`src/domain/study.ts`. Session durations use seconds. CLI input and weekly goals use minutes.
Dates are calendar dates, independent of UTC audit timestamps.

Create one LocalStorageRepository per client after mount. Call load() first.
Only null means a fresh start. On a decode error preserve UnreadableStudyData.raw from the original value
at `semigap:study-data` and offer a raw backup. Never auto-save defaults.
On StorageConflict reload before editing again. Where available, Web Locks serialize writes and BroadcastChannel invalidates drafts after imports. The snapshot check detects stale
tabs but cannot guarantee atomic writes across browsers or tabs. Surface quota
and permission failures without reporting success.

importBackup(text) returns a replacement preview for CLI arrays or v2 JSON.
CLI IDs become UUIDs. Export the current state with exportBackup(data) and
confirm replacement before save(preview). In Settings, export a backup first.
Import replaces all data and is disabled while a timer is active.

### Production checks

Use Node 24 and Python 3.12. Run from the repository root.

```sh
npm ci
python -m pip install -r requirements.txt -r tests/requirements-browser.txt
python -m playwright install --with-deps chromium firefox webkit
npm run lint
npm run typecheck
npm test
python -m pytest -q
npm run build
npm start -- -H 127.0.0.1 -p 3388
```

In another terminal, run each browser against the local production server.

```sh
python tests/browser.py chromium
python tests/browser.py firefox
python tests/browser.py webkit
```

These checks use isolated browser contexts and synthetic data. They exercise
keyboard focus, a reduced-motion viewport, session changes, timer recovery,
settings and cross-tab replacement. axe-core checks the dashboard, editor,
session log, timer, schedule and settings at 320, 390 and 1440 CSS pixels. Manual
screen-reader and real-device checks are still useful before a public release.

The initial dashboard defers Recharts until the selected period contains data.
For a comparable Lighthouse run use an empty profile and the production server.
Record the profile and data state alongside any scores.

## License

[MIT](LICENSE) · [Release notes](CHANGELOG.md)
