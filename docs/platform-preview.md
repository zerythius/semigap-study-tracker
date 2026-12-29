# Managed platform preview

The live deployment stays on Vercel. Its existing account service is unchanged. This preview starts with fresh Clerk identities and an empty Neon database. No D1 passwords, accounts or snapshots are copied. Local storage remains device-specific. Demo mode still runs entirely in memory.

## Build targets

- **Vercel** runs the entire Next.js application with the cloud API. The existing deployment remains the default. The managed preview refuses a Production environment or legacy Worker bindings.
- **Cloudflare Pages** can publish the output of `npm run build:pages` from `out/`. Set `PAGES_SITE_URL` to the intended origin before building. The isolated build excludes API routes and secrets. It supports local tracking and demo mode only. Connecting this build to a separate authenticated API and moving the public domain require a later cutover. Browser storage does not follow a domain change.

## Configure a separate Vercel preview

Scope all new values to Preview and the branch `feat/managed-platform`. Use Sensitive variables for secrets. Leave the existing Production values alone. Do not set SEMIGAP_WORKER_URL or SEMIGAP_SERVICE_KEY on this branch.

1. Create a dedicated Neon database. Run [001-study.sql](../db/001-study.sql) as the migration owner. Grant the runtime role schema usage and SELECT, INSERT, UPDATE on study_profiles. Only grant SELECT, INSERT, DELETE on study_files when enabling R2. Use its TLS connection string as DATABASE_URL.
2. Use a Clerk development application with verified email sign-in. Set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY. Set SITE_URL to the exact stable branch URL with HTTPS and no trailing slash. Allow this origin in Clerk. Only Clerk handles login messages and recovery. The server validates the Clerk session and derives ownership from its user ID.
3. Leave NEXT_PUBLIC_SEMIGAP_R2 unset for Clerk and Neon alone. This hides materials and disables the file API and receipts. To opt in later, set NEXT_PUBLIC_SEMIGAP_R2 to enabled. Use a private R2 bucket without public access. Give a dedicated S3 credential object read/write access to just that bucket. Set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.
4. Leave SEMIGAP_RECEIPTS unset for simulation. No Resend key, sender domain or real address is needed. See the receipt modes below.
5. Set NEXT_PUBLIC_SEMIGAP_PLATFORM to managed, then rebuild. The public settings for this integration are the platform and R2 selectors, the Clerk publishable key and the optional account lifecycle selector. Follow the [Worker setup and pause procedure](lifecycle.md#private-preview-with-a-dedicated-cloudflare-worker) before changing lifecycle mode. Keep the Worker credentials outside Vercel.

## Verification and limits

Check /api/health for Neon and Clerk readiness, plus R2 when enabled. Simulated email never contacts Resend. Sign in with two test users and verify independent records, conflicting saves, logout and cross-device reads. Test upload, download and removal across accounts. Preview all three email examples. Check the simulation box, save a manual backup on a test profile, and confirm the simulated receipt appears. Repeat in demo mode and confirm it never writes to cloud services.

Each profile has two independent private JSON snapshots. A manual backup replaces latest.json with the current synced record. The first successful Neon save and the first newer save at least 24 hours after the last automatic copy trigger a background update of automatic.json. There is no scheduled job during inactivity. Conditional writes prevent competing devices from replacing a newly written copy. Failures emit automatic_backup_failed and leave Neon intact. A later save retries.

In Settings, refresh the timestamps, download either copy or preview a restore. Stop any active timer and confirm the replacement. Study JSON excludes login credentials and material files. Restoring it leaves the separate materials library intact.

The separate materials library accepts up to 20 PDF, PNG or JPEG files per profile, 3 MB each. The server checks normalized names, extensions, byte limits and basic format markers at both ends of each file. This does not decode the full document or scan it for malware. Downloads are attachments. Metadata is stored in Neon and object paths use server-generated IDs.

Before production, test live provider credentials and complete the [account lifecycle checklist](lifecycle.md). Cleanup is opt-in and requires a migration, signed event delivery and a scheduler. Do not enable public registration on this preview. No existing service or database should be removed during these checks.

## Signed-out entry

In managed mode signed-out visitors see the sign-in form and a Daftar link.
The dashboard mounts only after Clerk resolves the user and Neon returns that
user's profile. Signing out unmounts the store. The explicit demo link opens
an in-memory dataset, and closing it returns signed-out visitors to the entry
page. Legacy and static builds retain local access. API authorization remains
server-side. The two-client repository test uses simulated identities and
PGlite, so verify real Clerk sessions separately before release.

## Authentication checks

The managed entry embeds localized Clerk forms. Open a private path such as
`/sessions` while signed out, switch to `/sessions?auth=signup`, and check that
the app returns to the intended path after login. Clerk owns the hash for
verification steps. Restarting verification removes that hash, reloads the
form and discards unsent input. Bot protection stays on.

Run `python tests/auth_browser.py` against a managed build on localhost:3447
with the placeholder development publishable key for example.clerk.accounts.dev.
The test blocks the SDK request to exercise the recovery screen, keyboard
navigation and accessibility at three widths. It needs no real credentials.
The SQLite browser suite checks independent login state in mobile and desktop
contexts. Neither suite proves a successful Turnstile challenge.

For provider acceptance, use two independent supported browsers on the private
branch URL, each authorized for Vercel Preview. Check the signed-out state
on both before signing in to the same synthetic account. Write a session,
confirm it on the other device, change its duration there, and wait for an
update on the first device. Sign out on one device and verify the other is
still signed in. Verify registration separately in a normal browser with
JavaScript and the Cloudflare challenge available. Never log session tokens,
passwords or screenshots containing secrets.


## Attachment failure handling

The API checks the quota before sending a private object to R2. Only after R2 accepts the upload does Neon publish a slot in the library. Two devices may attempt the last slot together. The database constraint picks one winner. The other request removes only its own newly generated object and returns HTTP 409.

A failed R2 delete leaves the metadata available for retry. An uncertain insert is checked by profile and file ID before cleanup. R2 and Neon do not share a transaction. A process interruption or a second outage can still leave an unreferenced object. Check file_request_failed and material_cleanup_failed in preview logs. Compare object IDs with study_files before any manual cleanup. Keep latest.json and automatic.json outside material cleanup.

## Backup receipt modes

In the managed R2 preview, open Pengaturan → Cadangan privat → Pratinjau email. View manual, automatic and failure examples in HTML and plain text. Viewing examples changes no stored data. The automatic and failure examples are illustrative only. They do not subscribe users to background email.

- **simulate** is the default. Checking the simulation box and saving a manual backup writes a real snapshot to R2. After a successful write, the API renders the same Resend payload with fictitious example.test addresses and returns it only to the requesting page. No delivery request, Clerk email lookup, receipt timestamp update or mailbox history occurs. Reload to clear the transient preview.
- **off** hides the controls. Unknown modes also disable delivery.
- **resend** requires an explicit server setting SEMIGAP_RECEIPTS=resend, a sending-only RESEND_API_KEY and SEMIGAP_MAIL_FROM set to a bare address on a verified sending domain. Keep these settings unset for simulation. A vercel.app website alias does not configure email delivery. A separate opt-in requests a real receipt only for the authenticated user's verified primary Clerk address. One attempt per profile per hour is reserved in Neon, including rejected or uncertain provider requests. Provider acceptance is not inbox delivery. An email failure never rolls back the R2 write.

The templates contain no session contents, file links, attachments or personal identifiers. Preview messages and mailbox contents are not persisted. Production, demo mode, Clerk authentication and the legacy recovery mailer are outside the receipt feature.
