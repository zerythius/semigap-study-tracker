import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createHealthCheck } from "../src/server/health";
import { onRequestError } from "../src/instrumentation";
import worker from "../cloudflare/worker";
import { fixture } from "./d1";

const url = "https://semigap-sync-production.zerythius.workers.dev";
const key = "a".repeat(64);
const ready = () => Response.json({ stage: "production", protocol: 2 });

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("SEMIGAP_CLOUD_BUILD", "enabled");
  vi.stubEnv("SEMIGAP_WORKER_URL", url);
  vi.stubEnv("SEMIGAP_SERVICE_KEY", key);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
});

test("GET checks the real Worker query without changing D1 or exposing metadata", async () => {
  const { DB, db } = fixture();
  try {
    db.exec("INSERT INTO deployment VALUES (1,'production')");
    const count = () => db.prepare("SELECT total_changes() AS n").get();
    const start = count();
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) =>
      worker.fetch(new Request(input, init), { DB, SERVICE_SECRET: key }),
    );
    const { GET } = await import("../src/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(count()).toEqual(start);
    db.exec("DROP TRIGGER revoke_on_password_change");
    expect(await createHealthCheck()()).toBe("unavailable");
  } finally {
    db.close();
  }
});

test("disabled preview is local and missing production configuration fails closed", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  vi.stubEnv("SEMIGAP_CLOUD_BUILD", "disabled");
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(await createHealthCheck()()).toBe("local");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(await createHealthCheck()()).toBe("unavailable");
  vi.stubEnv("SEMIGAP_CLOUD_BUILD", "enabled");
  vi.stubEnv("SEMIGAP_SERVICE_KEY", "");
  expect(await createHealthCheck()()).toBe("unavailable");
  expect(send).not.toHaveBeenCalled();
});

test("probe errors are generic, coalesced and recover after 15 seconds", async () => {
  vi.useFakeTimers();
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error(url + key))
    .mockResolvedValueOnce(ready());
  vi.stubGlobal("fetch", send);
  const { GET } = await import("../src/app/api/health/route");
  const pair = await Promise.all([GET(), GET()]);
  for (const result of pair) {
    expect(result.status).toBe(503);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).toEqual({ status: "unavailable" });
  }
  vi.advanceTimersByTime(14999);
  expect((await GET()).status).toBe(503);
  expect(send).toHaveBeenCalledTimes(1);
  expect(vi.mocked(console.error).mock.calls).toEqual([
    [JSON.stringify({ service: "semigap", event: "health_unavailable" })],
  ]);
  vi.advanceTimersByTime(1);
  expect((await GET()).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(2);
});

test("unexpected server errors omit headers, paths, error text and query strings", async () => {
  await onRequestError(
    new Error("private"),
    { method: "POST", path: "/?note=private", headers: { cookie: "private" } },
    {
      routerKind: "App Router",
      routeType: "route",
      routePath: "/private",
      revalidateReason: undefined,
    },
  );
  expect(vi.mocked(console.error).mock.calls).toEqual([
    [
      JSON.stringify({
        service: "semigap",
        event: "request_error",
        kind: "route",
      }),
    ],
  ]);
});
