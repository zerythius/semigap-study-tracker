# Release notes

## v2.5.0 · Progressive Web App

- Install Semigap with standalone display, Android and Apple icons, and quick access to Focus, Schedule and Overview.
- Open the separate device log offline after the first online visit.
- Show offline status and let the user defer updates until drafts are saved.

## v2.4.0-beta.3 · Dashboard personalization

- Personalize greetings, avatar colors and streak guidance.
- Show the remaining daily study suggestion and highlight the UTBK countdown.

## v2.4.0-beta.2 · Authentication and onboarding

- Check username format and confirm passwords during registration. Add password visibility controls and local strength feedback.
- Show a single-use recovery code after registration, with a fallback to account settings if issuance fails.
- Set a nickname, UTBK date and weekly goal in one optional step. Derive avatar initials from the display name.

## v2.4.0-beta.1 · Public sign-in

- Show sign-in, registration and offline account recovery before opening a synced dashboard. Return to the sign-in page on logout.
- Keep the public demo accessible without credentials and preserve explicit access to existing local records.
- Use the current Semigap accounts on Worker and D1. Managed accounts remain in private preview.

## v2.3.0 · Study analytics and UTBK countdown

- Count down to the first day of UTBK-SNBT 2027 or select a personal exam date. Keep the preference in backups and optional account sync.
- Explore 12 weeks of study activity, six calendar months of progress and 30 days of study time grouped by start hour.
- Try the charts with six months of in-memory demo history. Navigate by touch, mouse or keyboard.

## v2.2.1 · Production monitoring and reliability

- Check cloud readiness after deployment with a read-only health endpoint and a scheduled GitHub Actions workflow.
- Log server failures using fixed event names. Treat malformed Worker responses as service failures while keeping invalid client JSON at HTTP 400.
- Document incident triage, rollback and recovery in the [operations guide](docs/operations.md).

## v2.2.0 · Account sync

- Sign in with a username and password to sync study sessions, schedules, goals, timer state, categories and preferences across devices.
- Review and copy device records into an empty account. Sign out to return to the original device data.
- Reject stale writes and clear outdated drafts and Undo history after a replacement import.
- Keep the interactive demo entirely in memory.
- Optionally verify a recovery email, change or remove it and reset the password with a 15-minute email code. Local tests use an in-memory inbox.
- Generate a single-use recovery code and reset the password to revoke all sessions.
- Delete the cloud account after confirming the username and password. Keep existing device records.
- Check the Worker protocol and D1 environment marker before enabling a cloud deployment.

## v2.1.0 · Study schedules

- Plan one-time, daily, weekly, monthly and yearly study sessions with optional end dates and in-app reminders.
- Open a prefilled event in Google Calendar or download a recurring .ics file with a display alarm. Changes to either copy are independent.
- Browse the monthly calendar with a keyboard and manage recurring series in one place.
- Keep study plans separate from completed sessions. Existing v2 backups remain readable.

## v2.0.1 · Interactive demo

Explore 30 days of sample activity, edit a session, adjust a goal or try the timer. The demo runs entirely in memory and leaves your browser records unchanged. Choose **Keluar demo** to return.

## v2.0.0 · Web edition

Semigap now runs in the browser with an Indonesian interface, responsive dark layout and keyboard navigation.

- Track weekly goals, monthly hours, daily streaks and study time by category.
- Record time with Pomodoro or stopwatch and recover a running timer after reload.
- Add, edit, search and filter sessions. Undo a deletion from the notification.
- Export a backup or import a v2 snapshot or an original CLI session array.

### Moving from the CLI

Keep a copy of your CLI file (`data/data.json` by default). In Settings, export any existing web data, finish active timers and preview the import. Confirming replaces all web records. The CLI remains usable separately.

Study data stays in the current browser profile and origin. Cross-device sync and Google Calendar integration are outside this release.
