# Semigap production operations

## Check the live service

Run `node scripts/monitor.mjs` with Node 24. It calls the public [health endpoint](https://semigap-study-tracker.vercel.app/api/health) without credentials. Each attempt has a 12-second deadline. The script exits successfully only for HTTP 200 with JSON status `ok`. It waits 20 seconds between attempts and exits with code 1 after three failures. Redirects, HTML login pages and local-only deployments fail this check.

After the workflow reaches `main`, [Production health](https://github.com/zerythius/semigap-study-tracker/actions/workflows/monitor.yml) runs at minutes 13 and 43 of each hour. Use **Run workflow** on main after deployment. Check the actual run time and result. Scheduled runs can be delayed. Configure [GitHub Actions notifications](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs) for the schedule owner. No external alert service or automatic rollback is configured.

| GET /api/health | Meaning | Next step |
| --- | --- | --- |
| 200 · ok | The Worker accepted a read-only readiness check against the expected D1 environment and recovery schema. | Check the affected feature if users still report failures. |
| 200 · local | Cloud sync is off in this local or preview build. | Verify the target deployment before testing account features. |
| 503 · unavailable | The configured cloud service could not be verified. | Check the active deployment, Worker and binding below. |
| 404, redirect, timeout or invalid response | The monitor did not reach the expected handler. | Check the production domain and active commit before changing any service settings. |

The server shares one in-flight check and reuses the result for 15 seconds per warm instance. Responses use `Cache-Control: no-store`. The probe reads deployment metadata with an eight-second Worker timeout. It does not create accounts, test writes, verify actual email delivery or measure browser performance. A passing check cannot rule out errors in those paths.

## Investigate a failure

1. Record the UTC time, affected action, deployment ID and commit. Check Vercel runtime logs for service `semigap` on that deployment. Compare the first failure with the last successful run.
2. Use the event table below to narrow the investigation. Keep credentials, headers, raw exceptions and study data out of incident reports.
3. In Cloudflare, confirm that the active version of `semigap-sync-production` binds `DB` to `semigap-study-production`. Verify `SELECT environment FROM deployment WHERE singleton=1` returns `production`. Check the scoped service configuration against the [cloud setup](../cloudflare/README.md) without revealing either secret. Never point production at the preview database or edit a marker to pass a check.
4. If a write timed out, refresh the data before retrying. A write can finish after the browser stops waiting. Avoid replacing a cloud snapshot while investigating.

| Application event | What to inspect |
| --- | --- |
| health_unavailable | Worker availability, production settings, protocol and D1 schema |
| cloud_failure | Validated action name and timeout flag, then Worker status and D1 errors during that interval |
| request_error | Next.js server rendering or route failures in the active release |
| mail_delivery_failed | Background recovery delivery, only when email is enabled |

Application events contain fixed labels and booleans. Hosting providers maintain separate request logs. Keep access to those logs restricted.

## Recover a deployment

1. Record the last working app deployment and Worker version before a rollout. Check the [Vercel deployment list](https://vercel.com/zeryth/semigap-study-tracker/deployments) for the current production domain, branch and SHA. If a build failed before promotion, verify the previous version is still serving traffic.
2. For a confirmed regression in the live app, use [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) to select the previous compatible production deployment. On Hobby the immediately preceding production deployment is the rollback target. Check that its saved configuration is still valid.
3. Keep D1 data and additive schema changes intact. v2.2.1 requires no Worker deployment or database migration. If a separate Worker change caused the incident, verify compatibility with the restored app before reverting that Worker. Do not restore the database as part of an app rollback.
4. Check the production commit, dashboard and settings. A rollback to v2.2.0 predates this endpoint, so expect a 404 from the monitor. For that version verify the account panel and run a controlled sync check with a dedicated test account. Avoid real student records.
5. Fix forward in a PR, pass CI, then explicitly promote the verified deployment to resume automatic domain assignment. For v2.2.1 or later run the monitor again, retest the affected feature, and record the recovery time and results.

## Rehearse locally

Follow the [local integration setup](../cloudflare/README.md#local-integration-test). With the fixture and Next.js running, request `http://127.0.0.1:3388/api/health`. Expect `ok`. Stop only the local fixture, wait over 15 seconds and repeat for HTTP 503. Restart the fixture and wait over 15 seconds to verify recovery to `ok`. Restarting the in-memory fixture clears its synthetic accounts.
