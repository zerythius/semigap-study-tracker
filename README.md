# Semigap Study Tracker
## Web v2.0 (in development)

The Next.js App Router lives in `src/app`. The Python CLI remains available below.
Use Node.js 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Run `npm run lint`, `npm run typecheck` and `npm run build` before committing. Use `npm start` to serve the production build.

## Python CLI


A lightweight Python CLI application to log, track, and summarize daily study sessions across university coursework and UTBK/semigap preparation—built with a focus on clean logic, input validation, and safe JSON persistence.

## Features

- **Add Study Sessions:** Log date (defaults to today), category, subject/topic, duration in minutes, and optional notes.
- **View Study History:** Display all recorded sessions clearly with unique IDs.
- **Study Summary:** Aggregate total study sessions, total time, and per-category breakdown.
- **Input Validation & Normalization:**
  - Safe ID generation (`max_id + 1`) to avoid ID collisions after deletions.
  - Category normalization (`.strip()` and `.title()`) so `"utbk"` and `"UTBK"` stay unified.
  - Strict duration bounds (`1–720` minutes) and calendar-valid `YYYY-MM-DD` dates.
- **Safe JSON Storage:** Automatically initializes `data/data.json` on first run and creates a `.bak` backup instead of overwriting data if JSON corruption occurs.

## Architecture

```text
src/main.py (CLI & Core Validation)  <--->  src/storage.py (Safe JSON I/O & Backup)
                                                    |
                                                    v
                                            data/data.json (Local Storage)
```

- `src/storage.py` handles file existence checks, UTF-8 JSON serialization, and corruption backups (`CorruptedStorageError`).
- `src/main.py` separates pure validation/aggregation helpers (`generate_next_id`, `normalize_category`, `validate_duration`, `validate_date`, `calculate_summary`) from the interactive terminal loop (`run_cli`).

## Tech Stack

- **Language:** Python 3.10+ (Standard Library: `json`, `datetime`, `pathlib`, `shutil`)
- **Testing:** `pytest`

## Getting Started

1. **Clone the repository**
   ```bash
   git clone https://github.com/zerythius/semigap-study-tracker.git
   cd semigap-study-tracker
   ```

2. **Create and activate a virtual environment**
   ```bash
   python -m venv .venv
   # Windows (PowerShell)
   .\.venv\Scripts\Activate.ps1
   # macOS / Linux
   source .venv/bin/activate
   ```

3. **Install development/test dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Run the application**
   ```bash
   python src/main.py
   ```

5. **Run unit tests**
   ```bash
   pytest
   ```

## Project Structure

```text
semigap-study-tracker/
├── src/
│   ├── __init__.py
│   ├── main.py          # Interactive CLI, input validation, and summary logic
│   └── storage.py       # Safe JSON load/save and .bak corruption recovery
├── tests/
│   └── test_tracker.py  # Unit tests for logic, validation, and JSON recovery
├── .gitignore
├── LICENSE
├── README.md
└── requirements.txt
```

## What I Learned

- Why `len(data) + 1` breaks unique ID generation after deletions, and how `max_id + 1` prevents collisions.
- How separating storage I/O (`storage.py`) from validation and aggregation logic (`main.py`) makes code testable with `pytest`.
- Why silent fallback on `JSONDecodeError` risks permanent data loss, and how automatic `.bak` backups protect user data.

## License

This project is licensed under the [MIT License](LICENSE).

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
session log, timer and settings at 320, 390 and 1440 CSS pixels. Manual
screen-reader and real-device checks are still useful before a public release.

The initial dashboard defers Recharts until the selected period contains data.
For a comparable Lighthouse run use an empty profile and the production server.
Record the profile and data state alongside any scores.
