# Account deletion and storage operations

Account deletion is opt-in. Managed production is still blocked in both build and runtime. Keep the legacy Worker and D1 in service. Never reuse development data, credentials or buckets in production.

## Private Preview with a dedicated Cloudflare Worker

Use this path for the protected Vercel branch. Only the Worker receives Clerk events. Its scheduled handler has no public HTTP route. Never distribute the Vercel project automation key.

1. On a fresh Preview database, apply [001-study.sql](../db/001-study.sql) and [002-lifecycle.sql](../db/002-lifecycle.sql) in order as the migration owner. Create the two limited roles named below, apply the [runtime grants](platform-preview.md#configure-a-separate-vercel-preview), then run the binding and grant block below once with the actual Clerk Development instance ID. Apply [003-preview-worker.sql](../db/003-preview-worker.sql) last. It references both roles by name. For an existing database, verify the current binding before making changes.
2. Deploy `cloudflare/lifecycle.mjs` as the standalone module Worker `semigap-lifecycle-preview`. Bind the private R2 bucket `semigap-study-preview` as MATERIALS. Store the TLS PostgreSQL URL for semigap_jobs as the Worker secret MAINTENANCE_DATABASE_URL. The role must use the semigap database. Keep both Worker secrets out of the application.
3. Subscribe only to user.deleted in the Clerk development instance, targeting the Worker's /api/clerk/events path. Store its signing secret as CLERK_WEBHOOK_SIGNING_SECRET. Do not enable deletion before delivery is verified. The Worker rejects a different instance, stale signatures and unexpected object paths.
4. Configure a Cloudflare cron trigger every five minutes (`*/5 * * * *`). Select **Add**, then **Save**. Reload the settings page and confirm the schedule persists. A batch processes up to five jobs. Confirm that `SELECT public.study_worker_ready()` returns true and review failed invocations. A missing heartbeat for 20 minutes fails readiness. Test deletion on a fresh synthetic account only and verify delayed cleanup.
5. Set NEXT_PUBLIC_ACCOUNT_LIFECYCLE=worker on the feat/managed-platform Preview branch only and rebuild. Verify /api/health. The app records upload attempts and displays the Clerk profile controls. Both built-in POST routes stay disabled in worker mode. Never enable both schedulers. For the controlled UI test, enable self-deletion in Clerk Development only after checking delivery. Use a fresh synthetic account, try **Batal**, then follow the [acceptance checklist](release-candidate.md#before-public-rollout).

To pause, disable Clerk self-deletion first, let outstanding events and jobs drain, then unset the branch flag and redeploy. Leave the Worker running while webhook delivery is enabled. No automatic recovery of deleted data is possible.

## Alternative integrated deployment

The following checklist documents the original direct route for environments that can receive signed events privately. Skip steps 2–5 on the protected branch when using the dedicated Worker.

1. Use a disposable copy of the managed preview first. Test a database restore before enabling irreversible account deletion. Run db/001-study.sql followed by db/002-lifecycle.sql as the migration owner. Review the stage, instance and bucket before inserting the single binding row. Use dedicated login roles without ownership or inherited elevated privileges. The extra grants below assume the original application grants in platform-preview.md. Substitute the actual Clerk development instance ID and role names.

```sql
BEGIN;
INSERT INTO public.study_binding(instance_id,bucket,stage)
  VALUES ('ins_REPLACE_ME','semigap-study-preview','preview');
GRANT INSERT(profile_id,file_id) ON public.study_uploads TO semigap_preview;
GRANT USAGE ON SCHEMA public TO semigap_jobs;
GRANT SELECT ON public.study_binding TO semigap_jobs;
GRANT SELECT(profile_id,requested_at,retry_at,attempts),
      UPDATE(profile_id,retry_at,attempts) ON public.study_deletions TO semigap_jobs;
GRANT SELECT(profile_id,file_id,retry_at), DELETE ON public.study_uploads TO semigap_jobs;
GRANT EXECUTE ON FUNCTION public.study_forget(text), public.study_claim_upload() TO semigap_jobs;
COMMIT;
```

2. In the branch's private Vercel environment, use a separate sensitive MAINTENANCE_DATABASE_URL for the jobs role on the same Neon host and database. Require TLS. Keep the R2 credential restricted to the private preview bucket. Verify HeadBucket, ListObjectsV2 and deletion of a disposable test object only.
3. Configure a Clerk development endpoint for user.deleted at /api/clerk/events. Use the corresponding CLERK_INSTANCE_ID and sensitive CLERK_WEBHOOK_SIGNING_SECRET. Keep dashboard access private. Validate delivery through deployment protection before allowing self-deletion. Do not remove protection, expose a public share link or put credentials into a URL. If the webhook cannot reach this deployment, keep the feature disabled.
4. Set a separate random SEMIGAP_CLEANUP_SECRET of at least 32 characters in the branch and a trusted scheduler. Run `node scripts/cleanup.mjs` every five minutes with SITE_URL set to the exact branch origin. A private scheduler may use an approved deployment automation credential in VERCEL_AUTOMATION_BYPASS_SECRET. The script only accepts this branch and refuses redirects. Alert on nonzero exit. No scheduler or secret is created by merging this code.
5. For acceptance testing, set NEXT_PUBLIC_ACCOUNT_LIFECYCLE=enabled, keep receipts simulated, and rebuild. Enable self-deletion in Clerk only for the controlled test. In Settings open account management and use Clerk's own confirmation. Verify that deletion of synthetic account A leaves B unchanged, including objects and backups. Replay the signed event, confirm that a stale session cannot recreate A, and check the queue after the delayed second pass. Never use real accounts for this test.

## Monitoring and recovery

The managed health endpoint checks Neon, the Clerk instance and the R2 bucket. When enabled, it also checks the stage binding and backlog. The response is generic. Inspect fixed log labels identity_unavailable, storage_unavailable, cleanup_overdue, deletion_failed, cleanup_failed and material_cleanup_failed. The existing main-branch monitor still watches legacy production. Check private preview health separately. Simulated receipts make no Resend request. Real mail delivery failures are logged only when actual delivery is enabled.

A single database transaction removes the profile and cascading file metadata and records a pending profile UUID. A SHA-256 digest of the Clerk ID remains indefinitely to prevent replay or recreation. This is a pseudonymous record. Review retention before public release. Files can remain while a job is pending. The worker leases jobs for five minutes and deletes only recognized keys below a deleted profile's UUID. It verifies the prefix again at least 15 minutes after the event. Jobs older than one hour degrade health. New uploads record intent before PUT. Publication clears intent transactionally. After one hour the worker can retry unpublished files. Pre-existing orphan objects in active profiles require separate manual review.

If delivery fails, use Clerk's event retry after correcting the binding. If cleanup fails, repair storage permissions and rerun the scheduler. Never clear the queue manually. Unknown keys halt that job for review. To pause new deletions, disable self-deletion first and drain outstanding events and jobs before removing the feature flag. A rollback cannot restore deleted data.

## Future production preflight

Run `node scripts/readiness.mjs` in a segregated environment with proposed live settings. This checks configuration shape offline, including separate roles, the production bucket, live key prefixes, a custom HTTPS origin and simulated or disabled receipts. It never verifies ownership or grants. The script does not unlock production. A later release must explicitly bind the live instance, stage, worker target, monitoring and storage and verify the full lifecycle before cutover.
