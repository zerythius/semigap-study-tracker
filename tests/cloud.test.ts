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
  vi.restoreAllMocks();
  store.db.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
test("accepts 8–128 character passwords and rejects adjacent lengths", async () => {
  for (const length of [7, 129]) {
    for (const command of [signup, login]) {
      const response = await send({ ...command, password: "a".repeat(length) });
      expect(response.status).toBe(400);
    }
  }
  for (const length of [8, 128]) {
    const fields = { username: "student_" + length, password: "a".repeat(length) };
    await auth({ ...signup, ...fields });
    await auth({ ...login, ...fields });
  }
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

async function profile(cookie: string) {
  return (await (await send(read, cookie)).json()).account;
}
async function rotate(cookie: string) {
  const { id } = await profile(cookie);
  const result = await send(
    { action: "rotate", id, password: signup.password },
    cookie,
  );
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toContain("no-store");
  return (await result.json()).code as string;
}
const reset = (code: string) => ({
  action: "reset",
  username: signup.username,
  code,
  password: "new test password",
});
const privateQuery = async (body: object) => {
  const response = await fetch("https://worker.example", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
  return response.json();
};

test("readiness checks the database marker and reset trigger", async () => {
  expect(await privateQuery({ op: "ready" })).toBeNull();
  store.db.exec("INSERT INTO deployment VALUES (1,'preview')");
  expect(await privateQuery({ op: "ready" })).toEqual({
    stage: "preview",
    protocol: 2,
    email: 1,
  });
  store.db.exec("DROP TRIGGER revoke_on_password_change");
  expect(await privateQuery({ op: "ready" })).toBeNull();
});
test("registration issues a private single-use code that login never repeats", async () => {
  const response = await send(signup);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const { recovery, id } = await response.json();
  expect(recovery.code).toHaveLength(39);
  const stored = store.db.prepare("SELECT owner, digest FROM recovery_codes").get();
  expect(stored?.owner).toBe(id);
  expect(stored?.digest).not.toBe(recovery.code.replaceAll("-", ""));
  expect(await (await send(login)).json()).toEqual({});
  expect((await send(reset(recovery.code))).status).toBe(200);
  expect((await send(reset(recovery.code))).status).toBe(401);
});

test("registration keeps the new session if recovery issuance fails", async () => {
  store.db.exec("CREATE TRIGGER block_code BEFORE INSERT ON recovery_codes BEGIN SELECT RAISE(IGNORE); END");
  const response = await send(signup);
  expect(response.status).toBe(200);
  const account = await response.json();
  expect(account.recovery).toBeNull();
  expect((await profile(response.headers.get("set-cookie")!.split(";")[0])).id).toBe(account.id);
});

test("rotation replaces the previous code, stores only its digest and enforces expiry", async () => {
  const cookie = await auth();
  const first = await rotate(cookie);
  const second = await rotate(cookie);
  expect(first).not.toEqual(second);
  const stored = store.db.prepare("SELECT digest FROM recovery_codes").all();
  expect(stored).toHaveLength(1);
  expect(stored[0].digest).toMatch(/^[a-f0-9]{64}$/);
  expect((await send(reset(first))).status).toBe(401);
  store.db.exec("UPDATE recovery_codes SET expires=0");
  expect((await send(reset(second))).status).toBe(401);
  expect((await send(read, cookie)).status).toBe(200);
});
test("concurrent resets consume one code once, preserve the study snapshot and revoke both devices", async () => {
  const a = await auth(),
    b = await auth(login);
  const { id } = await profile(a);
  const data = newStudyData();
  data.settings.pomodoroMinutes = 45;
  expect((await send({ action: "save", version: 0, id, data }, a)).status).toBe(
    200,
  );
  const cmd = reset(await rotate(a));
  const results = await Promise.all([send(cmd), send(cmd)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  expect(results.every((r) => !r.headers.has("set-cookie"))).toBe(true);
  for (const device of [a, b])
    expect((await send(read, device)).status).toBe(401);
  expect((await send(login)).status).toBe(401);
  const next = await auth({ ...login, password: cmd.password });
  expect((await (await send(read, next)).json()).data).toEqual(data);
});
test("a pending sign-in verified before reset cannot create a session afterward", async () => {
  const a = await auth();
  const { id, verifier } = await privateQuery({
    op: "credentials",
    username: signup.username.toLowerCase(),
  });
  expect((await send(reset(await rotate(a)))).status).toBe(200);
  expect(
    await privateQuery({
      op: "issue",
      id,
      verifier,
      digest: "fixture",
      expires: Date.now() + 1000,
    }),
  ).toBeNull();
});
test("recovery and deletion require the active owner, password and a matching deletion name", async () => {
  const a = await auth(),
    b = await auth({ ...signup, username: "separate" });
  const { id, username } = await profile(a);
  for (const action of ["rotate", "delete"]) {
    const cmd = {
      action,
      id,
      password: signup.password,
      ...(action === "delete" ? { username } : {}),
    };
    for (const invalid of ["", b])
      expect((await send(cmd, invalid)).status).toBe(401);
    expect(
      (await send({ ...cmd, password: "incorrect test password" }, a)).status,
    ).toBe(401);
    if (action === "delete")
      expect((await send({ ...cmd, username: "separate" }, a)).status).toBe(
        401,
      );
    expect((await send(read, a)).status).toBe(200);
  }
  store.db.exec("UPDATE sessions SET expires=0");
  expect(
    (await send({ action: "rotate", id, password: signup.password }, a)).status,
  ).toBe(401);
});
test("deletion removes the account, recovery entry and all its sessions while preserving another account", async () => {
  const a = await auth(),
    b = await auth(login),
    other = await auth({ ...signup, username: "another" });
  const { id, username } = await profile(a);
  const code = await rotate(a);
  const result = await send(
    { action: "delete", id, username, password: signup.password },
    a,
  );
  expect(result.status).toBe(200);
  expect(result.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await send(read, b)).status).toBe(401);
  expect((await send(read, other)).status).toBe(200);
  expect((await send(reset(code))).status).toBe(401);
  const remaining = store.db.prepare("SELECT owner FROM recovery_codes").all();
  expect(remaining).toEqual([{ owner: (await profile(other)).id }]);
  expect(store.db.prepare("SELECT * FROM sessions").all()).toHaveLength(1);
  expect((await send(login)).status).toBe(401);
});
test("reset rejects invalid formats and shares the authentication limit", async () => {
  vi.spyOn(Date, "now").mockReturnValue(1770000000000);
  expect((await send(reset("short"))).status).toBe(400);
  const a = await auth();
  const code = await rotate(a);
  store.db.exec("UPDATE attempts SET hits=60");
  expect((await send(reset(code))).status).toBe(429);
  expect((await send(read, a)).status).toBe(200);
});

test("local-only builds never send account requests to a configured Worker", async () => {
  vi.stubEnv("SEMIGAP_CLOUD_BUILD", "disabled");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect((await send(signup)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
});
test("a failed revocation rolls back the password update and code consumption", async () => {
  const a = await auth();
  const cmd = reset(await rotate(a));
  store.db.exec(
    "CREATE TRIGGER fixture_failure BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'fixture'); END",
  );
  expect((await send(cmd)).status).toBe(503);
  expect((await send(read, a)).status).toBe(200);
  store.db.exec("DROP TRIGGER fixture_failure");
  await auth(login);
  expect((await send(cmd)).status).toBe(200);
});

// Exercise the actual route and Worker, replacing only the Next after-response
// queue and outbound mail provider. No network or real mailbox is needed.
const pending = vi.hoisted(() => [] as Array<() => Promise<void>>);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (job: () => Promise<void>) => pending.push(job),
}));
const email = "student@example.test";
const startMail = { action: "emailStart", username: signup.username, email };
const mailReset = (code: string) => ({
  action: "emailFinish",
  username: signup.username,
  code,
  password: "replacement test secret",
});
function fakeMail() {
  const upstream = globalThis.fetch;
  vi.stubEnv("RESEND_API_KEY", "fixture-only");
  vi.stubEnv("SEMIGAP_MAIL_FROM", "team@example.test");
  vi.stubEnv("SEMIGAP_TEST_MAIL", "");
  const box: { to: string[]; subject: string; text: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "https://worker.example") return upstream(url, init);
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer fixture-only",
    );
    box.push(JSON.parse(String(init.body)));
    return Response.json({ id: "accepted" });
  });
  return box;
}
type Inbox = ReturnType<typeof fakeMail>;
const latest = (box: Inbox) =>
  box.at(-1)!.text.match(/[a-f0-9]{4}(?:-[a-f0-9]{4}){2}/)![0];
async function recoverMail(payload = startMail) {
  const response = await send(payload);
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({});
  expect(pending).toHaveLength(1);
  await pending.shift()!();
}
async function begin(cookie: string, box: Inbox, address = email) {
  const { id } = await profile(cookie);
  const response = await send(
    { action: "verifyStart", id, password: signup.password, email: address },
    cookie,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({});
  expect(box.at(-1)?.to).toEqual([address.toLowerCase()]);
  return { action: "verifyFinish", code: latest(box), id, email: address };
}
async function linked() {
  const box = fakeMail(),
    cookie = await auth();
  const cmd = await begin(cookie, box);
  expect((await send(cmd, cookie)).status).toBe(200);
  return { box, cookie, id: cmd.id };
}
test("without a provider email delivery is disabled, and invalid addresses are rejected", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("SEMIGAP_TEST_MAIL", "");
  expect(await (await send({ action: "emailInfo" })).json()).toEqual({
    enabled: false,
  });
  expect((await send(startMail)).status).toBe(503);
  expect((await send({ ...startMail, email: "invalid" })).status).toBe(400);
});
test("verification requires the original session and address, confirms once and stays out of study backups", async () => {
  const box = fakeMail(),
    a = await auth(),
    b = await auth(login);
  const cmd = await begin(a, box, email.toUpperCase());
  expect((await send(cmd, b)).status).toBe(401);
  expect((await send({ ...cmd, email: "other@example.test" }, a)).status).toBe(
    401,
  );
  await recoverMail();
  expect(box).toHaveLength(1);
  expect((await send(cmd, a)).status).toBe(200);
  expect((await send(cmd, a)).status).toBe(401);
  expect(
    await (await send({ action: "emailInfo", id: cmd.id }, b)).json(),
  ).toEqual({ enabled: true, verified: email });
  expect(await (await send(read, a)).text()).not.toContain(email);
  expect(await (await send({ action: "emailInfo" })).json()).toEqual({
    enabled: true,
  });
});
test("mail recovery gives identical public replies and sends only for the verified pair", async () => {
  const { box, cookie, id } = await linked();
  await recoverMail({ ...startMail, username: "unlinked" });
  await recoverMail({ ...startMail, email: "missing@example.test" });
  expect(box).toHaveLength(1);
  await recoverMail();
  expect(box).toHaveLength(2);
  const cmd = mailReset(latest(box));
  const row = store.db.prepare("SELECT reset_hash FROM account_email").get()!;
  expect(row.reset_hash).toMatch(/^[a-f0-9]{64}$/);
  expect((await send(cmd)).status).toBe(200);
  expect((await send(cmd)).status).toBe(401);
  expect((await send(read, cookie)).status).toBe(401);
  const next = await auth({ ...login, password: cmd.password });
  expect(
    (await (await send({ action: "emailInfo", id }, next)).json()).verified,
  ).toBe(email);
});
test("expired verification and superseded or expired reset codes are rejected", async () => {
  const box = fakeMail(),
    a = await auth();
  const first = await begin(a, box);
  store.db.exec("UPDATE account_email SET verify_until=0");
  expect((await send(first, a)).status).toBe(401);
  expect((await send(await begin(a, box), a)).status).toBe(200);
  await recoverMail();
  const old = latest(box);
  await recoverMail();
  expect((await send(mailReset(old))).status).toBe(401);
  store.db.exec("UPDATE account_email SET reset_until=0");
  expect((await send(mailReset(latest(box)))).status).toBe(401);
});
test("address changes keep the old mailbox until confirmed, then invalidate its pending reset", async () => {
  const { box, cookie, id } = await linked();
  const change = await begin(cookie, box, "new@example.test");
  await recoverMail();
  const old = latest(box);
  expect((await send(change, cookie)).status).toBe(200);
  expect((await send(mailReset(old))).status).toBe(401);
  const remove = { action: "emailRemove", id, password: signup.password };
  expect(
    (await send({ ...remove, password: "incorrect password" }, cookie)).status,
  ).toBe(401);
  await recoverMail({ ...startMail, email: change.email });
  expect(box.at(-1)?.to).toEqual([change.email]);
  expect((await send(remove, cookie)).status).toBe(200);
  expect((await send(mailReset(latest(box)))).status).toBe(401);
});
test("offline recovery invalidates all pending email challenges, and account deletion clears the address", async () => {
  const { box, cookie, id } = await linked();
  const code = await rotate(cookie);
  await recoverMail();
  const cmd = mailReset(latest(box));
  expect((await send(reset(code))).status).toBe(200);
  expect((await send(cmd)).status).toBe(401);
  const password = reset(code).password;
  const next = await auth({ ...login, password });
  expect(
    (
      await send(
        { action: "delete", id, username: signup.username, password },
        next,
      )
    ).status,
  ).toBe(200);
  expect(store.db.prepare("SELECT * FROM account_email").all()).toHaveLength(0);
});
test("recovery email delivery is throttled even when there is no matching account", async () => {
  vi.spyOn(Date, "now").mockReturnValue(1770000000000);
  const box = fakeMail();
  for (let n = 0; n < 3; n++) await recoverMail();
  expect((await send(startMail)).status).toBe(429);
  expect(box).toHaveLength(0);
});
test("provider failures keep the previous verified address and public recovery response", async () => {
  const { cookie, id } = await linked();
  const normal = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === "https://api.resend.com/emails"
      ? Promise.resolve(new Response(null, { status: 503 }))
      : normal(url, init),
  );
  const failed = await send(
    {
      action: "verifyStart",
      id,
      password: signup.password,
      email: "changed@example.test",
    },
    cookie,
  );
  expect(failed.status).toBe(503);
  expect(
    (await (await send({ action: "emailInfo", id }, cookie)).json()).verified,
  ).toBe(email);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await recoverMail();
  expect(log).toHaveBeenCalledWith(
    JSON.stringify({ service: "semigap", event: "mail_delivery_failed" }),
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain(email);
});
test("email reset retires the offline code and pending verification in the same transaction", async () => {
  const { cookie, box, id } = await linked();
  const backup = await rotate(cookie);
  await begin(cookie, box, "different@example.test");
  await recoverMail();
  const cmd = mailReset(latest(box));
  const attempts = await Promise.all([send(cmd), send(cmd)]);
  expect(attempts.map((item) => item.status).sort()).toEqual([200, 401]);
  expect((await send(reset(backup))).status).toBe(401);
  expect(
    store.db
      .prepare("SELECT verify_hash,reset_hash FROM account_email WHERE owner=?")
      .get(id),
  ).toEqual({ verify_hash: null, reset_hash: null });
});

test("distinguishes malformed request JSON from bad Worker JSON without logging private data", async () => {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const bad = new NextRequest(origin + "/api/cloud", {
    method: "POST",
    headers: {
      origin,
      host: "tracker.example",
      "content-type": "application/json",
      "x-semigap": "1",
    },
    body: "{",
  });
  expect((await POST(bad)).status).toBe(400);
  expect(output).not.toHaveBeenCalled();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("private"))
      .mockRejectedValueOnce(new DOMException("private", "TimeoutError")),
  );
  for (const timeout of [false, true]) {
    const result = await send(signup);
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({});
    expect(output).toHaveBeenLastCalledWith(
      JSON.stringify({
        service: "semigap",
        event: "cloud_failure",
        action: "register",
        timeout,
      }),
    );
  }
  expect(output).toHaveBeenCalledTimes(2);
});
