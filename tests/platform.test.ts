import { importBackup } from "../src/storage/backup";
import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { syncProfile } from "../src/server/neon";
import { snapshot } from "../src/domain/cloud";
import { newStudyData } from "../src/domain/defaults";
import { materialName, objectKey } from "../src/server/files";
import { POST } from "../src/app/api/files/route";

const db = new PGlite();
const state = {
  owner: "student-a",
  mail: 0,
  objects: new Map<string, Uint8Array>(),
};
vi.mock("@neondatabase/serverless", () => ({
  neon:
    () =>
    async (parts: TemplateStringsArray, ...values: unknown[]) => {
      const query = parts.reduce(
        (out, s, i) => out + (i ? "$" + i : "") + s,
        "",
      );
      return (await db.query(query, values)).rows;
    },
}));
vi.mock("../src/server/managed", () => ({
  authenticate: async () =>
    state.owner
      ? {
          owner: state.owner,
          client: {
            users: {
              getUser: async () => ({
                primaryEmailAddress: {
                  verification: { status: "verified" },
                  emailAddress: "owner@example.test",
                },
              }),
            },
          },
        }
      : null,
}));
vi.mock("aws4fetch", () => ({
  AwsClient: class {
    async fetch(url: string, init: RequestInit) {
      if (init.method === "HEAD" || init.method === "GET") {
        const data = state.objects.get(url);
        return data
          ? new Response(init.method === "GET" ? new Uint8Array(data) : null, {
              headers: {
                "last-modified": new Date().toUTCString(),
                etag: '"test"',
              },
            })
          : new Response(null, { status: 404 });
      }
      if (init.method === "PUT")
        state.objects.set(url, init.body as Uint8Array);
      if (init.method === "DELETE") state.objects.delete(url);
      return new Response(null, { status: 200 });
    }
  },
}));
beforeAll(async () => {
  await db.exec(readFileSync("db/001-study.sql", "utf8"));
  vi.stubEnv("NEXT_PUBLIC_SEMIGAP_PLATFORM", "managed");
  vi.stubEnv("NEXT_PUBLIC_SEMIGAP_R2", "enabled");
  vi.stubEnv("R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("R2_BUCKET", "preview-bucket");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test");
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("SEMIGAP_MAIL_FROM", "semigap@example.test");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.resend.com/emails");
    const message = JSON.parse(String(init.body));
    expect(message.to).toEqual(["owner@example.test"]);
    expect(message.text).not.toContain("sessions");
    state.mail++;
    return new Response("{}");
  });
}, 30000);
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.close();
});
async function profile(owner: string) {
  return snapshot.parse((await syncProfile(owner, { action: "read" })).body);
}
it("starts fresh, validates ownership, rejects stale versions and preserves import generation", async () => {
  const a = await profile("a"),
    b = await profile("b");
  expect(a.account.id).not.toBe(b.account.id);
  const cmd = {
    action: "save",
    data: newStudyData(),
    version: 0,
    id: a.account.id,
    replace: true,
  } as const;
  expect((await syncProfile("b", cmd)).status).toBe(409);
  expect((await syncProfile("a", cmd)).status).toBe(200);
  expect((await syncProfile("a", cmd)).status).toBe(409);
  expect(await profile("a")).toMatchObject({ generation: 1, version: 1 });
  expect(
    (await syncProfile("b", { action: "read", id: a.account.id })).status,
  ).toBe(401);
  expect(
    (await syncProfile("a", { action: "read", id: a.account.id, since: 1 }))
      .body,
  ).toMatchObject({ data: null });
});
function send(id: string, action: string, body?: string) {
  return POST(
    new Request("https://preview.test/api/files?action=" + action, {
      method: "POST",
      headers: { "x-semigap": "1", "x-profile": id, "x-file-name": "math.pdf" },
      body,
    }),
  );
}
it("keeps files off when the preview uses only Clerk and Neon", async () => {
  vi.stubEnv("NEXT_PUBLIC_SEMIGAP_R2", undefined);
  try {
    expect((await send(crypto.randomUUID(), "backup&notify=1")).status).toBe(
      404,
    );
    expect(state.objects.size).toBe(0);
    expect(state.mail).toBe(0);
  } finally {
    vi.stubEnv("NEXT_PUBLIC_SEMIGAP_R2", "enabled");
  }
});
it("rejects mismatched files, path traversal, oversized uploads and unauthenticated users", async () => {
  expect(materialName("test.png", Buffer.from("%PDF-"))).toBeNull();
  expect(materialName("../doc.pdf", Buffer.from("%PDF-"))).toBeNull();
  expect(() => objectKey(crypto.randomUUID(), "../escape")).toThrow();
  const { account } = await profile("student-a");
  expect((await send(account.id, "upload", "a".repeat(3000001))).status).toBe(
    413,
  );
  state.owner = "";
  expect((await send(account.id, "list")).status).toBe(401);
  state.owner = "student-a";
});
it("isolates materials and backs up only the authenticated snapshot with opt-in, throttled mail", async () => {
  const a = await profile("student-a"),
    b = await profile("student-b");
  const upload = await send(a.account.id, "upload", "%PDF-1.7");
  expect(upload.status).toBe(201);
  const file = await upload.json();
  expect(await (await send(a.account.id, "list")).json()).toEqual({
    files: [file],
  });
  state.owner = "student-b";
  expect((await send(a.account.id, "list")).status).toBe(403);
  expect((await send(b.account.id, "download&id=" + file.id)).status).toBe(404);
  expect((await send(b.account.id, "remove&id=" + file.id)).status).toBe(404);
  state.owner = "student-a";
  expect((await send(a.account.id, "backup")).status).toBe(200);
  expect(state.mail).toBe(0);
  for (let i = 0; i < 2; i++) await send(a.account.id, "backup&notify=1");
  expect(state.mail).toBe(1);
  expect(state.objects.size).toBe(2);
  expect(
    await (await send(a.account.id, "download&id=" + file.id)).text(),
  ).toBe("%PDF-1.7");
  expect(
    importBackup(await (await send(a.account.id, "download")).text()),
  ).toEqual(a.data);
  expect(await (await send(a.account.id, "backups")).json()).toEqual({
    manual: expect.any(String),
    automatic: null,
    receipts: true,
  });
  expect((await send(a.account.id, "download&source=automatic")).status).toBe(
    404,
  );
  state.owner = "student-b";
  expect((await send(a.account.id, "download")).status).toBe(403);
  expect((await send(b.account.id, "download")).status).toBe(404);
  state.owner = "student-a";
  expect((await send(a.account.id, "remove&id=" + file.id)).status).toBe(200);
  expect(state.objects.size).toBe(1);
  expect(
    JSON.parse(new TextDecoder().decode([...state.objects.values()][0])),
  ).toEqual(a.data);
});

it("syncs two independent clients and discards access on logout or account switch", async () => {
  const { CloudRepository } = await import("../src/storage/cloud");
  const original = globalThis.fetch;
  let owner = "sync-a";
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (!owner) return Response.json({}, { status: 401 });
    const result = await syncProfile(owner, JSON.parse(String(init.body)));
    return Response.json(result.body ?? {}, { status: result.status });
  });
  try {
    const desktop = (await CloudRepository.connect())!;
    const phone = (await CloudRepository.connect())!;
    const first = newStudyData();
    first.settings.pomodoroMinutes = 32;
    await desktop.save(first);
    expect(await phone.poll()).toEqual(first);
    const second = newStudyData();
    second.settings.pomodoroMinutes = 41;
    await phone.save(second);
    expect(await desktop.poll()).toEqual(second);
    owner = "";
    expect(await CloudRepository.connect()).toBeNull();
    await expect(phone.poll()).rejects.toMatchObject({ status: 401 });
    owner = "sync-b";
    const other = (await CloudRepository.connect())!;
    expect(await other.load()).toEqual(newStudyData());
    await expect(desktop.poll()).rejects.toMatchObject({ status: 401 });
    await expect(desktop.save(first)).rejects.toThrow();
    expect(await other.poll()).toBeNull();
    owner = "sync-a";
    expect(await (await CloudRepository.connect())!.load()).toEqual(second);
  } finally {
    vi.stubGlobal("fetch", original);
  }
});
