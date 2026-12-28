import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Webhook } from "standardwebhooks";
import { PGlite } from "@electric-sql/pglite";
import { POST as event } from "../src/app/api/clerk/events/route";
import { POST as maintain } from "../src/app/api/maintenance/route";
import { cleanupOne, parsePage } from "../src/server/lifecycle";
import { syncProfile } from "../src/server/neon";
import { checkServices } from "../src/server/services";
const db = new PGlite();
const secret = "whsec_" + Buffer.alloc(32, 7).toString("base64");
const auth = "x".repeat(40);
const objects = new Set<string>();
const instance = vi.hoisted(() =>
  vi.fn(async () => ({ id: "ins_a", environmentType: "development" })),
);
vi.mock("@clerk/backend", () => ({
  createClerkClient: () => ({ instance: { get: instance } }),
}));
vi.mock("@neondatabase/serverless", () => ({
  neon:
    () =>
    async (parts: TemplateStringsArray, ...values: unknown[]) => {
      const sql = parts.reduce((out, s, i) => out + (i ? "$" + i : "") + s, "");
      return (await db.query(sql, values)).rows;
    },
}));
let failed = false;
function listing(prefix: string, keys: string[]) {
  return (
    "<ListBucketResult><Prefix>" +
    prefix +
    "</Prefix><KeyCount>" +
    keys.length +
    "</KeyCount><IsTruncated>false</IsTruncated>" +
    keys.map((key) => "<Contents><Key>" + key + "</Key></Contents>").join("") +
    "</ListBucketResult>"
  );
}
vi.mock("aws4fetch", () => ({
  AwsClient: class {
    async fetch(url: string, opts: RequestInit) {
      const u = new URL(url);
      if (opts.method === "HEAD")
        return new Response(null, { status: failed ? 503 : 200 });
      if (opts.method === "DELETE") {
        if (failed) return new Response(null, { status: 503 });
        objects.delete(u.pathname.split("/").slice(2).join("/"));
        return new Response(null, { status: 204 });
      }
      const prefix = u.searchParams.get("prefix")!;
      return new Response(
        listing(
          prefix,
          [...objects].filter((k) => k.startsWith(prefix)),
        ),
      );
    }
  },
}));
function request(
  owner: string,
  app = "ins_a",
  type = "user.deleted",
  invalid = false,
) {
  const body = JSON.stringify({
    type,
    instance_id: app,
    data: { id: owner, deleted: true },
  });
  const now = new Date();
  const headers = {
    "svix-id": "message",
    "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign("message", now, body),
  };
  return new Request("https://example.test/api/clerk/events", {
    headers,
    method: "POST",
    body: body + (invalid ? " " : ""),
  });
}
const count = async (table: string) =>
  (await db.query("SELECT * FROM " + table)).rows.length;
beforeAll(async () => {
  for (const [key, value] of Object.entries({
    NEXT_PUBLIC_ACCOUNT_LIFECYCLE: "enabled",
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_SEMIGAP_PLATFORM: "managed",
    NEXT_PUBLIC_SEMIGAP_R2: "enabled",
    CLERK_WEBHOOK_SIGNING_SECRET: secret,
    CLERK_INSTANCE_ID: "ins_a",
    MAINTENANCE_DATABASE_URL: "mock",
    SEMIGAP_CLEANUP_SECRET: auth,
    R2_BUCKET: "semigap-study-preview",
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_ACCESS_KEY_ID: "fixture",
    R2_SECRET_ACCESS_KEY: "fixture",
  }))
    vi.stubEnv(key, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const name of ["001-study", "002-lifecycle", "002-lifecycle"])
    await db.exec(readFileSync("db/" + name + ".sql", "utf8"));
  await db.exec(
    "INSERT INTO study_binding(instance_id,bucket,stage) VALUES ('ins_a','semigap-study-preview','preview')",
  );
}, 30000);
afterAll(async () => {
  await db.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("refuses unsigned, changed, unrelated and wrong-instance events and unauthorised workers", async () => {
  expect(
    (await event(request("user_A", "ins_a", "user.deleted", true))).status,
  ).toBe(400);
  expect((await event(new Request("https://example.test"))).status).toBe(400);
  expect((await event(request("user_A", "ins_b"))).status).toBe(403);
  expect((await event(request("user_A", "ins_a", "user.updated"))).status).toBe(
    204,
  );
  expect((await maintain(new Request("https://example.test"))).status).toBe(
    403,
  );
  expect(await count("study_deletions")).toBe(0);
});
it("isolates signed deletions, resists duplicates and stale sessions, retries R2 and catches late writes", async () => {
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  await db.query(
    "INSERT INTO study_profiles(id,clerk_id,snapshot) VALUES ($1,'user_A','{}'),($2,'user_B','{}')",
    [a, b],
  );
  const file = crypto.randomUUID();
  await db.query(
    "INSERT INTO study_files(profile_id,id,slot,name) VALUES($1,$2,1,'a.pdf')",
    [a, file],
  );
  const prefix = "profiles/" + a + "/";
  const other = "profiles/" + b + "/latest.json";
  for (const k of [
    "latest.json",
    "automatic.json",
    "materials/" + file,
    "materials/" + crypto.randomUUID(),
  ])
    objects.add(prefix + k);
  objects.add(other);
  for (let i = 0; i < 2; i++)
    expect((await event(request("user_A"))).status).toBe(204);
  expect(await count("study_files")).toBe(0);
  expect(await count("study_deletions")).toBe(1);
  await expect(
    db.query("UPDATE study_deletions SET profile_id=$1", [b]),
  ).rejects.toThrow();
  expect((await syncProfile("user_A", { action: "read" })).status).toBe(401);
  expect(await count("study_profiles")).toBe(1);
  failed = true;
  await expect(cleanupOne()).rejects.toThrow();
  failed = false;
  expect(await cleanupOne()).toBe("idle");
  await db.exec("UPDATE study_deletions SET retry_at=now()");
  expect(await cleanupOne()).toBe("pending");
  expect([...objects]).toEqual([other]);
  objects.add(prefix + "automatic.json");
  await db.exec(
    "UPDATE study_deletions SET retry_at=now(),requested_at=now()-interval '2 hours'",
  );
  await expect(checkServices()).rejects.toThrow();
  expect(await cleanupOne()).toBe("done");
  expect([...objects]).toEqual([other]);
  expect(await cleanupOne()).toBe("idle");
  await checkServices();
});
it("reclaims interrupted uploads only after the grace period and never published objects", async () => {
  const id = crypto.randomUUID(),
    published = crypto.randomUUID(),
    orphan = crypto.randomUUID();
  await db.query(
    "INSERT INTO study_profiles(id,clerk_id,snapshot) VALUES ($1,'user_C','{}')",
    [id],
  );
  await db.query(
    "INSERT INTO study_uploads(profile_id,file_id) VALUES ($1,$2),($1,$3)",
    [id, published, orphan],
  );
  await db.query(
    "INSERT INTO study_files(profile_id,id,slot,name) VALUES($1,$2,1,'a.pdf')",
    [id, published],
  );
  const prefix = "profiles/" + id + "/materials/";
  objects.add(prefix + published);
  objects.add(prefix + orphan);
  expect(await count("study_uploads")).toBe(1);
  expect(await cleanupOne()).toBe("idle");
  await db.exec("UPDATE study_uploads SET retry_at=now()");
  expect(await cleanupOne()).toBe("done");
  expect(objects.has(prefix + published)).toBe(true);
  expect(objects.has(prefix + orphan)).toBe(false);
});
it("fails closed on malformed or cross-profile listings", () => {
  for (const xml of [
    "",
    listing("a/", ["b/latest.json"]),
    listing("x/", []),
    listing("a/", ["a/unknown"]),
  ])
    expect(() => parsePage(xml, "a/")).toThrow();
});
it("detects provider errors and deployment mismatches without live mail", async () => {
  failed = true;
  await expect(checkServices()).rejects.toThrow();
  failed = false;
  instance.mockResolvedValueOnce({
    id: "ins_wrong",
    environmentType: "development",
  });
  await expect(checkServices()).rejects.toThrow();
  vi.stubEnv("R2_BUCKET", "another");
  expect((await event(request("user_B"))).status).toBe(503);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await event(request("user_B"))).status).toBe(404);
  expect(
    (
      await maintain(
        new Request("https://example.test", {
          headers: { authorization: "Bearer " + auth },
        }),
      )
    ).status,
  ).toBe(404);
});
