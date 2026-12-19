# Optional cloud storage

The default build runs locally without credentials. For cloud builds, the browser sends same-origin JSON to the Next.js route at `/api/cloud`. The route verifies the origin, validates the payload with Zod, and calls a Worker using a server-only key. The Worker accepts a fixed set of parameterized queries against one D1 binding. Never reuse credentials or databases between preview and production.

## Deployment

1. Create a new D1 database for this environment. Run `schema.sql` on the empty database.
2. Deploy `worker.ts` as a module Worker with a D1 binding named `DB`. Configure a unique, randomly generated 32-byte hex value as the Worker secret `SERVICE_SECRET`. The Worker rejects requests without it.
3. In Vercel set `SEMIGAP_WORKER_URL` to the HTTPS Worker URL and `SEMIGAP_SERVICE_KEY` to the matching secret. Set both as Sensitive in the intended scope **before building**. Limit preview credentials to a trusted branch. Never put them in browser code or logs.
4. Redeploy, create a test account and copy a sample log. Sign in on a second device, change a goal, refresh the first device, then verify sign-out restores the original log. Rotate credentials by updating both services and redeploying.

## Data and limits

- The route stores a salted scrypt verifier (N 32768, r 8, p 3) and issues a random 30-day session cookie with HttpOnly, SameSite=Lax and Secure on HTTPS. D1 stores the SHA-256 digest of the session token. Logout revokes the current device session. Other devices stay signed in.
- Authentication is limited to 10 attempts per normalized username and 60 per source address in a fixed 15-minute window. On Vercel the route uses the platform forwarding header. Other deployments share a single fallback address bucket. Expired sessions and rate buckets are cleaned on the next authentication attempt.
- One account holds one versioned study snapshot. The whole request must fit in 800,000 bytes. Each write checks both the active session owner and expected version in one statement. A replacement also increments the generation so other devices discard drafts and pending Undo actions. Simultaneous edits require manual retry. There is no field-level merge.
- Notes and study records are readable by database administrators. The Worker service key grants privileged access to this environment. There is no email recovery, account deletion UI or end-to-end encryption in this preview. Use synthetic data for testing.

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
python tests/cloud_browser.py
```

Restart the fixture between runs. Unset both variables and rebuild to return to local-only mode. The normal `npm test` suite runs the API and SQL tests in memory without environment configuration.
