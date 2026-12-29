import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { automatic, objectRequest, storage } from "./files";
import { database } from "./neon";

export function lifecycleEnabled() {
  return (
    process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed" &&
    process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled" &&
    process.env.VERCEL_ENV !== "production" &&
    process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "enabled"
  );
}

export function workerEnabled() {
  return (
    process.env.VERCEL_ENV === "preview" &&
    process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed" &&
    process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled" &&
    process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "worker"
  );
}

// This connection has no direct rights on study_profiles or study_files.
export async function maintenance() {
  const url = process.env.MAINTENANCE_DATABASE_URL;
  if (!url || !process.env.CLERK_INSTANCE_ID || !process.env.R2_BUCKET)
    throw Error("Missing binding");
  const sql = database(url);
  const [binding] =
    await sql`SELECT singleton FROM public.study_binding WHERE stage='preview' AND instance_id=${process.env.CLERK_INSTANCE_ID} AND bucket=${process.env.R2_BUCKET}`;
  if (!binding) throw Error("Invalid binding");
  return sql;
}

export async function forget(owner: string) {
  const sql = await maintenance();
  await sql`SELECT public.study_forget(${owner})`;
}

const page = z.object({
  Prefix: z.string(),
  IsTruncated: z.enum(["true", "false"]),
  KeyCount: z.coerce.number().int().nonnegative(),
  Contents: z.array(z.object({ Key: z.string() })).default([]),
});
export function parsePage(xml: string, prefix: string) {
  if (xml.includes("<!") || XMLValidator.validate(xml) !== true)
    throw Error("Invalid inventory");
  const parsed = new XMLParser({
    processEntities: false,
    parseTagValue: false,
    trimValues: false,
    isArray: (key) => key === "Contents",
  }).parse(xml);
  const data = page.parse(parsed.ListBucketResult);
  if (
    data.Prefix !== prefix ||
    data.KeyCount !== data.Contents.length ||
    (!data.KeyCount && data.IsTruncated === "true")
  )
    throw Error("Incomplete inventory");
  return data.Contents.map(({ Key }) => {
    if (!Key.startsWith(prefix)) throw Error("Unexpected prefix");
    const name = Key.slice(prefix.length);
    if (name === "automatic.json") return automatic;
    if (name === "latest.json") return undefined;
    if (!name.startsWith("materials/")) throw Error("Unexpected object");
    return z.uuid().parse(name.slice("materials/".length));
  });
}

async function inventory(id: string) {
  const { client, base } = storage();
  const prefix = "profiles/" + z.uuid().parse(id) + "/";
  const query = new URLSearchParams({
    "list-type": "2",
    prefix,
    "max-keys": "24",
  });
  const response = await client.fetch(base + "?" + query, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Inventory unavailable");
  return parsePage(await response.text(), prefix);
}

// Always list from the beginning after deleting a page. A timeout or a
// competing invocation can only cause an idempotent repeat of the same work.
export async function cleanupOne() {
  const sql = await maintenance();
  const [job] =
    await sql`UPDATE public.study_deletions SET attempts=attempts+1,retry_at=now()+interval '5 minutes'
 WHERE profile_id=(SELECT profile_id FROM public.study_deletions WHERE profile_id IS NOT NULL AND retry_at<=now()
 ORDER BY retry_at LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING profile_id, attempts`;
  if (!job) {
    const [upload] = await sql`SELECT * FROM public.study_claim_upload()`;
    if (!upload) return "idle";
    const owner = z.uuid().parse(upload.owner_uuid);
    const file = z.uuid().parse(upload.file_uuid);
    await objectRequest("DELETE", owner, file);
    await sql`DELETE FROM public.study_uploads WHERE profile_id=${owner} AND file_id=${file}`;
    return "done";
  }
  const id = z.uuid().parse(job.profile_id);
  const keys = await inventory(id);
  for (let i = 0; i < keys.length; i += 6) {
    await Promise.all(
      keys.slice(i, i + 6).map((file) => objectRequest("DELETE", id, file)),
    );
  }
  if (keys.length && (await inventory(id)).length) return "pending";
  // Delay completion past in-flight uploads and background backups.
  const [done] = await sql`UPDATE public.study_deletions SET profile_id=NULL
 WHERE profile_id=${id} AND attempts=${job.attempts} AND requested_at<now()-interval '15 minutes' RETURNING attempts`;
  return done ? "done" : "pending";
}
