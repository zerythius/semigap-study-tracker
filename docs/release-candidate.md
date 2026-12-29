# Managed accounts · Release candidate

**v2.4.0-rc.1 · 29 December 2026** · [Draft PR #7](https://github.com/zerythius/semigap-study-tracker/pull/7)

The candidate is ready for review in a protected Preview. Production still uses the existing account service. The package and lockfile use 2.4.0-rc.1. Version 2.3.0 identifies the earlier analytics and UTBK work. This candidate does not switch public traffic or migrate accounts.

## Choose the right deployment

| Target | Entry and storage | What to verify |
| --- | --- | --- |
| [Public demo](https://semigap.vercel.app/?demo=1) | In-memory sample data | Log a session and reload to reset it |
| Public Vercel app | Local browser data or optional Worker and D1 accounts | Use the [production operations guide](operations.md) |
| [Protected branch](https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app) | Clerk Development, Neon and a private R2 bucket | Verify sign-in, conflicts, backups and cleanup |
| Static Pages build | Local browser data and demo | Verify the exported site works without account APIs |

Existing D1 users and credentials stay in place. New Clerk identities start with empty profiles. A user can transfer study data by exporting JSON and confirming an import into the intended profile. Keep the original export private. Attachments and credentials are outside that file.

## Deploy the protected branch

1. Check out `feat/managed-platform`. Follow the [local checks](../README.md#production-checks) with Node 24 and Python 3.12. Run `npm run build:pages` separately for the static export.
2. For a fresh environment, follow the [platform setup](platform-preview.md#configure-a-separate-vercel-preview) and [Worker checklist](lifecycle.md#private-preview-with-a-dedicated-cloudflare-worker). For an existing Preview, inspect the binding and grants before making changes. The binding insert is a one-time operation.
3. Confirm the public selectors below on the single Vercel Preview branch. Keep deployment protection enabled. Use the stable branch origin for sign-in and writes. The generated deployment URL is useful for a health probe.
4. Rebuild the branch after editing public settings. Match the commit SHA and Preview environment in Vercel. Open [branch health](https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app/api/health) in an authorized session. Expect HTTP 200 and `{"status":"ok"}`. A login page is inconclusive. A 503 requires investigation before further testing.

| Setting | Expected value |
| --- | --- |
| `NEXT_PUBLIC_SEMIGAP_PLATFORM` | `managed` |
| `NEXT_PUBLIC_SEMIGAP_R2` | `enabled` |
| `NEXT_PUBLIC_ACCOUNT_LIFECYCLE` | `worker` |
| `SITE_URL` | `https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app` |
| `SEMIGAP_RECEIPTS` | Unset or `simulate` |

Only the lifecycle Worker needs the jobs connection and webhook signing secret. Keep real email delivery off. Simulating a receipt still writes a real backup when the user saves one.

## Candidate checks

The candidate passed 150 Vitest tests and 8 Python tests. The cleanup test verifies that another account keeps its profile and backup across both scheduled sweeps.

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `python -m pytest -q`, `npm run build` and `npm run build:pages` in the [test environment](../README.md#production-checks). The Worker integration test uses an embedded database and an in-memory bucket to exercise signed deletion, duplicate delivery and late attachments. No live credentials are needed.

## Previous Preview evidence

The [tested application commit](https://github.com/zerythius/semigap-study-tracker/commit/849a12c8f5305357c0f1559bb5b1f78f0d5f0935) passed [GitHub Actions](https://github.com/zerythius/semigap-study-tracker/actions/runs/52309659222). Its [Vercel build](https://vercel.com/zeryth/semigap-study-tracker/AZsZXoqYTpShnM5siM9uPKt87SXV) reached Ready and branch health returned ok.

- Local checks passed 149 Vitest tests and 8 pytest tests. Chromium, Firefox and WebKit exercised the local UI at 320, 390 and 1440 pixels and the legacy account flow with disposable SQLite. The managed entry recovery test used a blocked SDK in Chromium.
- On 28 December, a new synthetic user signed into Preview and saved a manual backup. Cancelling deletion preserved the profile. Confirming it in the app ended the session. The profile disappeared from Neon and the backup disappeared from R2. The Worker closed the job after three checks. The other three profiles retained their IDs and versions.
- The live test exposed a conflicting translation. The corrected prompt and placeholder share the phrase **Hapus akun**. A regression test covers the correction. The live deletion preceded the translation fix.

## Before public rollout

- [ ] Repeat the corrected flow on a disposable profile with an attachment. Check **Pengaturan → Kelola atau hapus akun → Buka pengaturan akun → Keamanan**. Verify cancellation and the exact phrase before any irreversible action. Confirm the intended account and obtain approval before deleting it.
- [ ] Verify the stable origin, real-device registration challenge, two-device edits, independent logout and a restore from a private backup. Check that restoring JSON leaves materials intact.
- [ ] Review retention of the identity digest and the scope of the Worker bucket binding. Confirm separate live resources, alerting, restore drills and an approved production migration plan. Managed production remains blocked in code. Merging this branch alone cannot enable it.
- [ ] Resolve or record the development-tool exceptions. ESLint 9.39.5 satisfies the current Next plugin peer ranges but is [out of support](https://eslint.org/version-support/). Recheck the ESLint 10 upgrade when the plugins support it. The tested Vercel build also warned about npm's environment setting `cache-dir`.
- [ ] Review the change log and verify the exact stable release commit in CI before tagging. Keep the preview database, bucket and Clerk instance separate from live resources.

## Pause and recover

Disable Clerk self-deletion first. Keep signed delivery and scheduled cleanup active until pending events and jobs drain. Then remove the branch lifecycle flag and redeploy the last known good compatible Preview. Recheck health and a synthetic sign-in. Reverting application code cannot recover deleted data. Follow the [lifecycle recovery steps](lifecycle.md#monitoring-and-recovery) for failed deliveries. The existing production monitor checks D1 only.
