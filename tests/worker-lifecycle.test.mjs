import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { it, expect, afterEach, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import worker, { processJob } from "../cloudflare/lifecycle.mjs";
import { checkWorker } from "../scripts/readiness.mjs";
const secret = "whsec_" + Buffer.alloc(32, 2).toString("base64");
const env = {
  CLERK_WEBHOOK_SIGNING_SECRET: secret,
  MAINTENANCE_DATABASE_URL:
    "postgresql://semigap_jobs:fixture@ep-example.aws.neon.tech/semigap?sslmode=require",
  MATERIALS: {},
};
const id = crypto.randomUUID();
function req(instance = "ins_a", age = 0, change = false) {
  const body = JSON.stringify({
    type: "user.deleted",
    instance_id: instance,
    data: { id: "user_Test", deleted: true },
  });
  const t = new Date(Date.now() - age);
  return new Request("https://example.test/api/clerk/events", {
    method: "POST",
    body: change ? body.replace("Test", "Fake") : body,
    headers: {
      "svix-id": "evt",
      "svix-timestamp": String(Math.floor(t.getTime() / 1000)),
      "svix-signature": new Webhook(secret).sign("evt", t, body),
      "content-length": String(body.length),
    },
  });
}
afterEach(() => vi.unstubAllGlobals());
it("rejects changed, stale and foreign events, accepts a standard signed deletion", async () => {
  const send = vi.fn(async () =>
    Response.json({ rows: [{ instance_id: "ins_a" }] }),
  );
  vi.stubGlobal("fetch", send);
  expect((await worker.fetch(req("ins_a", 0, true), env)).status).toBe(400);
  expect((await worker.fetch(req("ins_a", 400000), env)).status).toBe(400);
  expect(
    (
      await worker.fetch(
        new Request("https://example.test/api/maintenance"),
        env,
      )
    ).status,
  ).toBe(404);
  expect(send).not.toHaveBeenCalled();
  expect((await worker.fetch(req("ins_other"), env)).status).toBe(403);
  expect((await worker.fetch(req(), env)).status).toBe(204);
  expect(send).toHaveBeenCalledTimes(3);
  expect(JSON.parse(send.mock.calls.at(-1)[1].body).params).toEqual([
    "user_Test",
  ]);
});
it("only deletes account keys after validating every key, then checks again", async () => {
  const prefix = "profiles/" + id + "/";
  const sql = vi.fn(async () => [{ profile_id: id, attempts: 1 }]);
  const store = {
    list: vi.fn(async () => ({
      objects: [
        { key: prefix + "automatic.json" },
        { key: "profiles/" + crypto.randomUUID() + "/latest.json" },
      ],
    })),
    delete: vi.fn(),
  };
  await expect(processJob(sql, store)).rejects.toThrow();
  expect(store.delete).not.toHaveBeenCalled();
  store.list
    .mockResolvedValueOnce({ objects: [{ key: prefix + "latest.json" }] })
    .mockResolvedValueOnce({ objects: [], truncated: false });
  await processJob(sql, store);
  expect(store.delete).toHaveBeenCalledWith([prefix + "latest.json"]);
  expect(sql.mock.calls.at(-1)[0]).toContain("15 minutes");
});
it("reports the heartbeat only after successful scheduled cleanup", async () => {
  const send = vi
    .fn(async () => Response.json({ rows: [] }))
    .mockResolvedValueOnce(Response.json({ rows: [{ instance_id: "ins_a" }] }));
  vi.stubGlobal("fetch", send);
  await worker.scheduled({}, env);
  expect(JSON.parse(send.mock.calls.at(-1)[1].body).query).toContain(
    "worker_at=now()",
  );
  send.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(worker.scheduled({}, env)).rejects.toThrow(
    "Preview cleanup failed",
  );
});
it("isolates maintenance credentials from the Vercel branch", () => {
  const settings = {
    SITE_URL:
      "https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app",
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_SEMIGAP_R2: "enabled",
    R2_BUCKET: "semigap-study-preview",
    CLERK_SECRET_KEY: "sk_test_fixture",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_fixture",
  };
  expect(() => checkWorker(settings)).not.toThrow();
  expect(() => checkWorker({ ...settings, ...env })).toThrow();
  expect(() =>
    checkWorker({ ...settings, VERCEL_ENV: "production" }),
  ).toThrow();
});

it("cleans backups and late attachments only for the deleted owner", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE semigap_preview; CREATE ROLE semigap_jobs;");
    for (const name of ["001-study", "002-lifecycle", "003-preview-worker"])
      await db.exec(readFileSync("db/" + name + ".sql", "utf8"));
    await db.exec(`INSERT INTO study_binding(instance_id,bucket,stage)
      VALUES ('ins_a','semigap-study-preview','preview')`);
    const other = crypto.randomUUID();
    const file = crypto.randomUUID();
    await db.query(
      `INSERT INTO study_profiles(id,clerk_id,snapshot)
       VALUES ($1,'user_Test','{}'),($2,'user_Other','{}')`,
      [id, other],
    );
    await db.query(
      "INSERT INTO study_files(profile_id,id,slot,name) VALUES ($1,$2,1,'notes.pdf')",
      [id, file],
    );
    const prefix = "profiles/" + id + "/";
    const retained = "profiles/" + other + "/latest.json";
    const keys = new Set([
      prefix + "latest.json",
      prefix + "automatic.json",
      prefix + "materials/" + file,
      retained,
    ]);
    const bucket = {
      async list({ prefix, limit }) {
        const matches = [...keys].filter((key) => key.startsWith(prefix));
        return {
          objects: matches.slice(0, limit).map((key) => ({ key })),
          truncated: matches.length > limit,
        };
      },
      async delete(batch) {
        for (const key of batch) keys.delete(key);
      },
    };
    vi.stubGlobal("fetch", async (_, init) => {
      const { query, params } = JSON.parse(init.body);
      const { rows } = await db.query(query, params);
      return Response.json({ rows });
    });
    const bindings = { ...env, MATERIALS: bucket };
    for (let i = 0; i < 2; i++)
      expect((await worker.fetch(req(), bindings)).status).toBe(204);
    expect((await db.query("SELECT id FROM study_profiles")).rows).toEqual([{ id: other }]);
    expect((await db.query("SELECT id FROM study_files")).rows).toHaveLength(0);
    const queue = async () =>
      (await db.query("SELECT profile_id, attempts FROM study_deletions")).rows;
    await worker.scheduled({}, bindings);
    expect([...keys]).toEqual([retained]);
    expect(await queue()).toEqual([{ profile_id: id, attempts: 1 }]);

    // An in-flight upload can finish after the first sweep.
    keys.add(prefix + "materials/" + crypto.randomUUID());
    await db.exec(`UPDATE study_deletions SET retry_at=now(),
      requested_at=now()-interval '16 minutes'`);
    await worker.scheduled({}, bindings);
    expect([...keys]).toEqual([retained]);
    expect(await queue()).toEqual([{ profile_id: null, attempts: 2 }]);
  } finally {
    await db.close();
  }
}, 30000);
