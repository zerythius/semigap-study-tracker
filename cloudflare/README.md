# Optional cloud storage

The default build runs locally without credentials. For cloud builds, the browser sends same-origin JSON to the Next.js route at `/api/cloud`. The route verifies the origin, validates the payload with Zod, and calls a Worker using a server-only key. The Worker accepts a fixed set of parameterized queries against one D1 binding. Never reuse credentials or databases between preview and production.

## Deployment

1. Use separate preview and production databases. Back up existing records first. Apply `schema.sql` to each database. It adds the recovery table, deployment marker table, session owner index and revocation trigger to the existing preview schema and can be run again.
2. Verify the database name and binding in Cloudflare before inserting its marker once. For the preview database run `INSERT INTO deployment VALUES (1, 'preview')`. Only in the production database run `INSERT INTO deployment VALUES (1, 'production')`. Check `SELECT environment FROM deployment`. If a marker differs from the expected stage, stop and check the binding. Never relabel a database to pass a build.
3. Deploy this revision of `worker.ts` as a module Worker under the project's `zerythius.workers.dev` subdomain with its D1 binding named `DB`. Use the Worker names `semigap-sync-preview` and `semigap-sync-production` for their respective stages. Set a different random 32-byte hex secret in each Worker's `SERVICE_SECRET`. Older Workers do not support password recovery. Upgrade preview first.
4. Set `SEMIGAP_WORKER_URL` to the Worker HTTPS origin and `SEMIGAP_SERVICE_KEY` to the matching secret as Sensitive Vercel variables in the appropriate scope. Restrict preview to the trusted branch. Do not use public environment variables. During a Vercel build, Next checks the Worker protocol, SQL objects and stage marker with a read-only call. An unavailable or mismatched preview builds in local-only mode. Production builds fail when the check fails. Rebuild after a binding or secret change.
5. In the private preview, use disposable records to test migration, sync, code rotation, reset, reauthentication and deletion on two devices. Verify the original device records remain. Check cloud controls are visible before declaring readiness. Repeat after production activation with a dedicated test account. Keep the previous deployment available for rollback. Revert the app before rolling back the Worker and leave additive schema objects intact.

## Data and limits

- The route stores a salted scrypt verifier (N 32768, r 8, p 3) and issues a random 30-day session cookie with HttpOnly, SameSite=Lax and Secure on HTTPS. D1 stores the SHA-256 digest of the session token. Logout revokes the current device session. Other devices stay signed in.
- Authentication is limited to 10 attempts per normalized username and 60 per source address in a fixed 15-minute window. On Vercel the route uses the platform forwarding header. Other deployments share a single fallback address bucket. Expired sessions and rate buckets are cleaned on the next authentication attempt.
- Recovery needs a code created while signed in and confirmed with the current password. Only its digest is stored. A new code supersedes the old one. A reset checks the code and its 365-day expiry and updates the verifier in one statement. The trigger removes the code and sessions before the transaction completes. A login still in flight must match the current verifier to insert a session.
- One account holds one versioned study snapshot. The whole request must fit in 800,000 bytes. Each write checks both the active session owner and expected version in one statement. A replacement also increments the generation so other devices discard drafts and pending Undo actions. Simultaneous edits require manual retry. There is no field-level merge.
- Notes and study records are readable by database administrators. The Worker service key grants privileged access to this environment. There is no email recovery or end-to-end encryption. Account deletion removes active records. Platform backups and rate-limit counters follow their own retention rules. Use synthetic data for testing.

## Local integration test

Use Node.js 24 and install the browser dependencies documented in the repository README. These commands run the real Worker code against disposable in-memory SQLite with the small D1 adapter in `tests/d1.ts`. Run them from the repository root, with ports 3388 and 3399 free.

```bash
export SEMIGAP_WORKER_URL=http://127.0.0.1:3399
export SEMIGAP_SERVICE_KEY=local-test-only
npm run build
node tests/worker.mjs &
worker=$!
node_modules/.bin/next start -H 127.0.0.1 -p 3388 &
server=$!
trap 'kill "$server" "$worker"' EXIT
curl --retry 12 --retry-delay 1 --retry-connrefused -fsS http://127.0.0.1:3388/ -o /dev/null
for engine in chromium firefox webkit; do python tests/cloud_browser.py "$engine"; done
```

Restart the fixture between runs. Unset both variables and rebuild to return to local-only mode. The normal `npm test` suite runs the API and SQL tests in memory without environment configuration.
