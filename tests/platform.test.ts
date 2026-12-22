import { importBackup } from "../src/storage/backup";
import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { syncProfile } from "../src/server/neon";
import { snapshot } from "../src/domain/cloud";
import { newStudyData } from "../src/domain/defaults";
import { materialName, objectKey } from "../src/server/files";
import { POST } from "../src/app/api/files/route";

const pdf = "%PDF-1.7\nstartxref\n9\n%%EOF";
const db = new PGlite();
const state = {
  owner: "student-a",
  mail: 0,
  lookups: 0,
  verified: true,
  failure: "",
  pause: undefined as undefined | (() => Promise<void>),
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
      if (query.includes("INSERT INTO study_files") && state.failure === "sql")
        throw Error("fixture");
      const result = await db.query(query, values);
      if (query.includes("INSERT INTO study_files") && state.failure === "ack")
        throw Error("fixture");
      return result.rows;
    },
}));
vi.mock("../src/server/managed", () => ({
  authenticate: async () =>
    state.owner
      ? {
          owner: state.owner,
          client: {
            users: {
              getUser: async () => {
                state.lookups++;
                return {
                  primaryEmailAddress: {
                    verification: {
                      status: state.verified ? "verified" : "unverified",
                    },
                    emailAddress: "owner@example.test",
                  },
                };
              },
            },
          },
        }
      : null,
}));
vi.mock("aws4fetch", () => ({
  AwsClient: class {
    async fetch(url: string, init: RequestInit) {
      if (state.failure === init.method)
        return new Response(null, { status: 503 });
      if (init.method === "PUT") await state.pause?.();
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
  vi.stubEnv("SEMIGAP_RECEIPTS", "resend");
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("SEMIGAP_MAIL_FROM", "semigap@example.test");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.resend.com/emails");
    const message = JSON.parse(String(init.body));
    expect(message.to).toEqual(["owner@example.test"]);
    expect(message.text).not.toContain("sessions");
    expect(message.html).toContain("Zeryth Labs");
    expect(init.redirect).toBe("error");
    state.mail++;
    if (state.failure === "mail") return new Response(null, { status: 503 });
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
  const upload = await send(a.account.id, "upload", pdf);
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
  for (const outcome of ["accepted", "limited"])
    expect(
      await (await send(a.account.id, "backup&notify=resend")).json(),
    ).toEqual({ outcome });
  expect(state.mail).toBe(1);
  expect(state.objects.size).toBe(2);
  expect(
    await (await send(a.account.id, "download&id=" + file.id)).text(),
  ).toBe(pdf);
  expect(
    importBackup(await (await send(a.account.id, "download")).text()),
  ).toEqual(a.data);
  expect(await (await send(a.account.id, "backups")).json()).toEqual({
    manual: expect.any(String),
    automatic: null,
    receiptMode: "resend",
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

it("checks file framing and rejects empty, truncated and mismatched inputs", () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const jpg = Buffer.from("ffd8ffe000100102ffda000801020304ffd9", "hex");
  for (const [name, body] of [
    ["猫.PNG", png],
    ["Foto.jpeg", jpg],
    ["UTBK.pdf", Buffer.from(pdf)],
  ] as const) {
    expect(materialName(name, body)).toBe(name);
    expect(materialName(name, body.subarray(0, -1))).toBeNull();
    expect(materialName(name, Buffer.alloc(0))).toBeNull();
    expect(
      materialName(name, Buffer.concat([body, Buffer.from("extra")])),
    ).toBeNull();
  }
  expect(materialName("cover.pdf", png)).toBeNull();
  expect(materialName(".hidden.pdf", Buffer.from(pdf))).toBeNull();
});
it("keeps failed uploads invisible and permits retries after delete failure", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const id = (await profile((state.owner = "failure-test"))).account.id;
  const count = state.objects.size;
  try {
    for (const failure of ["PUT", "sql"]) {
      state.failure = failure;
      expect((await send(id, "upload", pdf)).status).toBe(503);
      expect(await (await send(id, "list")).json()).toEqual({ files: [] });
      expect(state.objects.size).toBe(count);
    }
    state.failure = "ack";
    const response = await send(id, "upload", pdf);
    expect(response.status).toBe(201);
    const file = await response.json();
    state.failure = "DELETE";
    expect((await send(id, "remove&id=" + file.id)).status).toBe(503);
    expect(await (await send(id, "list")).json()).toEqual({ files: [file] });
    expect((await send(id, "download&id=" + file.id)).status).toBe(200);
    state.failure = "";
    expect((await send(id, "remove&id=" + file.id)).status).toBe(200);
    expect(state.objects.size).toBe(count);
    expect(JSON.stringify(log.mock.calls)).not.toContain(id);
  } finally {
    state.failure = "";
    log.mockRestore();
    state.owner = "student-a";
  }
});
it("keeps an in-flight upload private and discards the losing object at the slot limit", async () => {
  const id = (await profile((state.owner = "quota"))).account.id;
  const count = state.objects.size;
  const full = pdf.replace(
    "startxref",
    " ".repeat(3_000_000 - pdf.length) + "startxref",
  );
  try {
    expect((await send(id, "upload", full)).status).toBe(201);
    for (let n = 1; n < 19; n++)
      expect((await send(id, "upload", pdf)).status).toBe(201);
    const started = Promise.withResolvers<void>(),
      release = Promise.withResolvers<void>();
    state.pause = async () => {
      started.resolve();
      await release.promise;
    };
    const slow = send(id, "upload", pdf);
    await started.promise;
    state.pause = undefined;
    expect((await (await send(id, "list")).json()).files).toHaveLength(19);
    expect((await send(id, "upload", pdf)).status).toBe(201);
    release.resolve();
    expect((await slow).status).toBe(409);
    expect((await send(id, "upload", pdf)).status).toBe(409);
    expect(state.objects.size).toBe(count + 20);
    const { files } = await (await send(id, "list")).json();
    expect(files).toHaveLength(20);
    for (const file of files)
      expect((await send(id, "remove&id=" + file.id)).status).toBe(200);
    expect(state.objects.size).toBe(count);
  } finally {
    state.pause = undefined;
    state.owner = "student-a";
  }
}, 15000);
it("keeps automatic snapshots isolated when the signed-in account changes", async () => {
  const { saveAutomatic } = await import("../src/server/backups");
  const a = (await profile("auto-a")).account.id,
    b = (await profile("auto-b")).account.id;
  const data = newStudyData();
  data.settings.pomodoroMinutes = 39;
  await saveAutomatic(a, 1, data);
  const action = "download&source=automatic";
  try {
    state.owner = "auto-b";
    expect((await send(a, action)).status).toBe(403);
    expect((await send(b, action)).status).toBe(404);
    state.owner = "auto-a";
    const res = await send(a, action);
    expect(res.headers.get("content-disposition")).toBe("attachment");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(importBackup(await res.text())).toEqual(data);
  } finally {
    state.owner = "student-a";
  }
});

it("simulates the receipt locally by default even with provider credentials", async () => {
  const id = (await profile((state.owner = "simulate"))).account.id;
  const { mail, lookups } = state;
  vi.stubEnv("SEMIGAP_RECEIPTS", undefined);
  try {
    expect(await (await send(id, "backups")).json()).toMatchObject({
      receiptMode: "simulate",
    });
    expect(await (await send(id, "backup&notify=resend")).json()).toEqual({
      outcome: "unavailable",
    });
    const result = await (await send(id, "backup&notify=simulate")).json();
    expect(result).toMatchObject({
      outcome: "simulated",
      preview: {
        to: ["pelajar@example.test"],
        from: "Semigap <notifikasi@example.test>",
      },
    });
    expect(result.preview.html).toContain("Cadanganmu siap");
    expect(result.preview.text).toContain("Zeryth Labs");
    for (const value of [
      id,
      "owner@example.test",
      "fixture",
      "sessions",
      "clerk_id",
    ])
      expect(JSON.stringify(result)).not.toContain(value);
    expect(state.mail).toBe(mail);
    expect(state.lookups).toBe(lookups);
    expect(
      (
        await db.query("SELECT receipt_at FROM study_profiles WHERE id=$1", [
          id,
        ])
      ).rows,
    ).toEqual([{ receipt_at: null }]);
  } finally {
    vi.stubEnv("SEMIGAP_RECEIPTS", "resend");
    state.owner = "student-a";
  }
});
it("rejects stale simulation consent and preserves R2 on delivery failure", async () => {
  const id = (await profile((state.owner = "provider"))).account.id;
  const { mail } = state;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const request = async (mode: string) =>
      (await send(id, "backup&notify=" + mode)).json();
    expect(await request("simulate")).toEqual({ outcome: "unavailable" });
    state.verified = false;
    expect(await request("resend")).toEqual({ outcome: "unverified" });
    expect(state.mail).toBe(mail);
    state.verified = true;
    state.failure = "mail";
    expect(await request("resend")).toEqual({ outcome: "failed" });
    expect(state.mail).toBe(mail + 1);
    expect((await send(id, "download")).status).toBe(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain("@");
  } finally {
    state.failure = "";
    state.owner = "student-a";
    state.verified = true;
    log.mockRestore();
  }
});
it("never builds a success receipt after a failed backup", async () => {
  const id = (await profile((state.owner = "failed-backup"))).account.id;
  const { mail, lookups } = state;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    state.failure = "PUT";
    for (const mode of ["resend", "simulate"]) {
      vi.stubEnv("SEMIGAP_RECEIPTS", mode);
      const response = await send(id, "backup&notify=" + mode);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({});
    }
    expect(state.mail).toBe(mail);
    expect(state.lookups).toBe(lookups);
  } finally {
    vi.stubEnv("SEMIGAP_RECEIPTS", "resend");
    state.failure = "";
    state.owner = "student-a";
    log.mockRestore();
  }
});
