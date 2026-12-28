// Standalone module for semigap-lifecycle-preview only. No public maintenance route.
const bucket = "semigap-study-preview";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const bytes = (s) => new TextEncoder().encode(s);
const base64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function event(request, secret) {
  const id = request.headers.get("svix-id");
  const time = request.headers.get("svix-timestamp");
  const signatures = request.headers.get("svix-signature");
  if (
    !id ||
    !/^\d{10}$/.test(time) ||
    !signatures ||
    Math.abs(Date.now() / 1000 - Number(time)) > 300
  )
    return null;
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 65536) return null;
  const payload = await request.text();
  if (bytes(payload).length !== length) return null;
  const key = await crypto.subtle.importKey(
    "raw",
    base64(secret.slice(6)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  for (const part of signatures.split(" ")) {
    if (!part.startsWith("v1,")) continue;
    if (
      await crypto.subtle.verify(
        "HMAC",
        key,
        base64(part.slice(3)),
        bytes(id + "." + time + "." + payload),
      )
    )
      return JSON.parse(payload);
  }
  return null;
}

// Use Neon's single-statement HTTP endpoint with parameterized values.
async function connect(env, send) {
  const url = new URL(env.MAINTENANCE_DATABASE_URL);
  if (
    !env.MATERIALS ||
    url.protocol !== "postgresql:" ||
    url.username !== "semigap_jobs" ||
    url.pathname !== "/semigap" ||
    !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) ||
    !url.password
  )
    throw Error("Invalid binding");
  const api = "https://" + url.hostname.replace(/^[^.]+/, "api") + "/sql";
  async function sql(query, params = []) {
    const response = await send(api, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": url.href,
        "Neon-Array-Mode": "false",
        "Neon-Raw-Text-Output": "true",
      },
      body: JSON.stringify({ query, params }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("Database unavailable");
    const { rows } = await response.json();
    if (!Array.isArray(rows)) throw Error("Bad response");
    return rows;
  }
  const [binding] = await sql(
    "SELECT instance_id FROM public.study_binding WHERE bucket=$1 AND stage='preview'",
    [bucket],
  );
  if (!binding?.instance_id) throw Error("Unbound");
  return { sql, instance: binding.instance_id };
}

export async function processJob(sql, store) {
  const [job] =
    await sql(`UPDATE public.study_deletions SET attempts=attempts+1,retry_at=now()+interval '5 minutes'
 WHERE profile_id=(SELECT profile_id FROM public.study_deletions WHERE profile_id IS NOT NULL AND retry_at<=now()
 ORDER BY retry_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING profile_id, attempts`);
  if (!job) {
    const [upload] = await sql("SELECT * FROM public.study_claim_upload()");
    if (!upload) return false;
    const { owner_uuid: id, file_uuid: file } = upload;
    if (!uuid.test(id) || !uuid.test(file)) throw Error("Invalid upload");
    await store.delete("profiles/" + id + "/materials/" + file);
    await sql(
      "DELETE FROM public.study_uploads WHERE profile_id=$1 AND file_id=$2",
      [id, file],
    );
    return true;
  }
  const id = job.profile_id;
  if (!uuid.test(id)) throw Error("Invalid profile");
  const prefix = "profiles/" + id + "/";
  const page = await store.list({ prefix, limit: 24 });
  const keys = page.objects.map(({ key }) => {
    if (!key.startsWith(prefix)) throw Error("Invalid prefix");
    const name = key.slice(prefix.length);
    if (
      name !== "latest.json" &&
      name !== "automatic.json" &&
      !(name.startsWith("materials/") && uuid.test(name.slice(10)))
    )
      throw Error("Unknown file");
    return key;
  });
  if (keys.length) await store.delete(keys);
  const check = await store.list({ prefix, limit: 1 });
  if (!check.objects.length && !check.truncated)
    await sql(
      `UPDATE public.study_deletions SET profile_id=NULL WHERE profile_id=$1 AND attempts=$2 AND requested_at<now()-interval '15 minutes'`,
      [id, job.attempts],
    );
  return true;
}

const worker = {
  async fetch(req, env) {
    if (
      req.method !== "POST" ||
      new URL(req.url).pathname !== "/api/clerk/events"
    )
      return new Response(null, { status: 404 });
    if (!env.CLERK_WEBHOOK_SIGNING_SECRET?.startsWith("whsec_"))
      return new Response(null, { status: 503 });
    let evt;
    try {
      evt = await event(req, env.CLERK_WEBHOOK_SIGNING_SECRET);
    } catch {
      evt = null;
    }
    if (!evt) return new Response(null, { status: 400 });
    if (evt.type !== "user.deleted") return new Response(null, { status: 204 });
    if (
      evt.data?.deleted !== true ||
      !/^user_[a-zA-Z0-9]{1,128}$/.test(evt.data?.id)
    )
      return new Response(null, { status: 400 });
    try {
      const { sql, instance } = await connect(env, fetch);
      if (evt.instance_id !== instance)
        return new Response(null, { status: 403 });
      await sql("SELECT public.study_forget($1)", [evt.data.id]);
      return new Response(null, { status: 204 });
    } catch {
      return new Response(null, { status: 503 });
    }
  },
  async scheduled(_controller, env) {
    try {
      const { sql } = await connect(env, fetch);
      for (let i = 0; i < 5; i++)
        if (!(await processJob(sql, env.MATERIALS))) break;
      await sql(
        "UPDATE public.study_binding SET worker_at=now() WHERE stage='preview' AND bucket=$1",
        [bucket],
      );
    } catch {
      throw Error("Preview cleanup failed");
    }
  },
};
export default worker;
