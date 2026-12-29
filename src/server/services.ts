import { createClerkClient } from "@clerk/backend";
import { storage } from "./files";
import { database } from "./neon";
import { maintenance, lifecycleEnabled, workerEnabled } from "./lifecycle";
import { report } from "./monitoring";

async function identity() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const client = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    const instance = await Promise.race([
      client.instance.get(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error()), 6000);
      }),
    ]);
    if (
      instance.environmentType !== "development" ||
      (process.env.CLERK_INSTANCE_ID &&
        instance.id !== process.env.CLERK_INSTANCE_ID)
    )
      throw Error();
  } catch {
    report({ event: "identity_unavailable" });
    throw Error("Identity unavailable");
  } finally {
    clearTimeout(timer);
  }
}
async function bucket() {
  try {
    const { client, base } = storage();
    const result = await client.fetch(base, {
      method: "HEAD",
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
      redirect: "error",
    });
    if (!result.ok) throw Error();
  } catch {
    report({ event: "storage_unavailable" });
    throw Error("Storage unavailable");
  }
}
async function backlog() {
  if (workerEnabled()) {
    const [row] = await database()`SELECT public.study_worker_ready() AS ready`;
    if (row?.ready !== true) {
      report({ event: "cleanup_overdue" });
      throw Error("Missing worker heartbeat or overdue cleanup");
    }
    return;
  }
  const sql = await maintenance();
  const [row] =
    await sql`SELECT EXISTS(SELECT FROM public.study_deletions WHERE profile_id IS NOT NULL AND requested_at<now()-interval '1 hour') OR EXISTS(SELECT FROM public.study_uploads WHERE retry_at<now()-interval '1 hour') AS overdue`;
  if (row?.overdue !== false) {
    report({ event: "cleanup_overdue" });
    throw Error("Cleanup overdue");
  }
}
export async function checkServices() {
  await Promise.all([
    identity(),
    process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled" && bucket(),
    (lifecycleEnabled() || workerEnabled()) && backlog(),
  ]);
}
