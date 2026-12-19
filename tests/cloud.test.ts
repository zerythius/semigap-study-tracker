import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../src/app/api/cloud/route";
import worker from "../cloudflare/worker";
import { fixture } from "./d1";
import { newStudyData } from "../src/domain/defaults";
import { CloudRepository } from "../src/storage/cloud";
import { StorageConflict } from "../src/storage/local-storage";

let store: ReturnType<typeof fixture>;
const origin = "https://tracker.example";
const signup = {
  action: "register",
  username: "Tester_01",
  password: "test password 22",
};
const login = { ...signup, action: "login" };
const read = { action: "read" };
const key = "unit-test";
function send(payload: unknown, cookie = "", source = origin) {
  return POST(
    new NextRequest(origin + "/api/cloud", {
      method: "POST",
      headers: {
        cookie,
        host: "tracker.example",
        origin: source,
        "x-semigap": "1",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    }),
  );
}
async function auth(payload = signup) {
  const result = await send(payload);
  expect(result.status).toBe(200);
  const value = result.headers.get("set-cookie")!;
  expect(value).toMatch(/HttpOnly/);
  expect(value).toMatch(/Secure/);
  return value.split(";")[0];
}
beforeEach(() => {
  store = fixture();
  vi.stubEnv("SEMIGAP_SERVICE_KEY", key);
  vi.stubEnv("SEMIGAP_WORKER_URL", "https://worker.example");
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    worker.fetch(new Request(url, init), { DB: store.DB, SERVICE_SECRET: key }),
  );
});
afterEach(() => {
  store.db.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
test("validates origin, payload, size, service key and configuration", async () => {
  expect((await send(read, "", "https://different.example")).status).toBe(403);
  expect((await send({ ...signup, password: "short" })).status).toBe(400);
  expect((await send({ ...signup, username: "a".repeat(800000) })).status).toBe(
    413,
  );
  expect((await send(read)).status).toBe(401);
  expect(
    (await fetch("https://worker.example", { method: "POST" })).status,
  ).toBe(403);
  vi.stubEnv("SEMIGAP_SERVICE_KEY", "");
  expect((await send(read)).status).toBe(503);
});
test("normalizes usernames and stores only verifiers and session digests", async () => {
  const token = await auth();
  const result = await (await send(read, token)).json();
  expect(result.account.username).toBe("tester_01");
  expect(result.version).toBe(0);
  expect(result.data).toEqual(newStudyData());
  expect(
    store.db.prepare("select verifier from accounts").get()?.verifier,
  ).not.toContain(signup.password);
  expect(
    store.db.prepare("select digest from sessions").get()?.digest,
  ).not.toEqual(token.split("=")[1]);
  expect((await send({ ...signup, username: "tester_01" })).status).toBe(409);
  expect((await send({ ...login, password: "wrong password" })).status).toBe(
    401,
  );
  expect((await send({ ...login, username: "unknown" })).status).toBe(401);
});
test("two devices share a snapshot, reject stale changes and isolate other accounts", async () => {
  const a = await auth(),
    b = await auth(login),
    other = await auth({ ...signup, username: "other" });
  const {
    account: { id },
    data,
  } = await (await send(read, a)).json();
  data.settings.pomodoroMinutes = 35;
  const save = { action: "save", replace: true, version: 0, id, data };
  expect((await send({ ...save, data: {} }, a)).status).toBe(400);
  expect((await send(save, other)).status).toBe(401);
  expect((await send(save, a)).status).toBe(200);
  expect((await send({ ...save, data: newStudyData() }, b)).status).toBe(409);
  expect((await (await send(read, b)).json()).generation).toBe(1);
  expect((await (await send(read, b)).json()).data).toEqual(data);
  expect(
    (await (await send({ ...read, id, since: 1 }, a)).json()).data,
  ).toBeNull();
  expect((await (await send(read, other)).json()).data).toEqual(newStudyData());
  expect((await send({ ...read, id }, other)).status).toBe(401);
  expect((await send({ action: "logout", id }, a)).status).toBe(200);
  expect((await send(read, a)).status).toBe(401);
  expect((await send(read, b)).status).toBe(200);
  store.db.exec("UPDATE sessions SET expires=0");
  expect((await send(read, b)).status).toBe(401);
  expect((await send({ ...save, version: 1 }, b)).status).toBe(401);
});
test("limits authentication attempts per normalized user", async () => {
  vi.spyOn(Date, "now").mockReturnValue(1770000000000);
  try {
    store.db.exec(
      "CREATE TRIGGER throttle AFTER INSERT ON attempts BEGIN UPDATE attempts SET hits=10; END",
    );
    await auth();
    expect((await send({ ...login, username: "tester_01" })).status).toBe(429);
  } finally {
    vi.restoreAllMocks();
  }
});
test("client keeps the last read version until a save succeeds or a poll refreshes it", async () => {
  const account = { id: crypto.randomUUID(), username: "user" };
  const data = newStudyData();
  const fake = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ version: 0, generation: 0, account, data }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(
      Response.json({ version: 1, generation: 0, account, data }),
    )
    .mockResolvedValueOnce(
      Response.json({ version: 1, generation: 0, account, data: null }),
    )
    .mockResolvedValueOnce(Response.json({ version: 2 }));
  vi.stubGlobal("fetch", fake);
  const repo = await CloudRepository.connect();
  await expect(repo!.save(data)).rejects.toBeInstanceOf(StorageConflict);
  expect(repo?.version).toBe(0);
  expect(await repo!.poll()).toEqual(data);
  expect(await repo!.poll()).toBeNull();
  await repo!.save(data);
  expect(repo?.version).toBe(2);
  expect(JSON.parse(fake.mock.calls[4][1].body)).toMatchObject({
    id: account.id,
    version: 1,
  });
});
test("a delayed poll cannot replace a newer save", async () => {
  const account = { id: crypto.randomUUID(), username: "example" };
  const data = newStudyData();
  const baseline = { account, data, version: 1, generation: 0 };
  const deferred = Promise.withResolvers<Response>();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(baseline))
      .mockReturnValueOnce(deferred.promise)
      .mockResolvedValueOnce(Response.json({ version: 2 })),
  );
  const repo = await CloudRepository.connect();
  const pending = repo!.poll();
  await repo!.save(data, true);
  deferred.resolve(Response.json({ ...baseline, version: 2 }));
  expect(await pending).toBeNull();
  expect(repo!.generation).toBe(1);
  expect(repo!.version).toBe(2);
});
