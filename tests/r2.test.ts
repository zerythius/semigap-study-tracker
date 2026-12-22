import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { importBackup } from "../src/storage/backup";
import { saveAutomatic } from "../src/server/backups";
import { automatic, objectRequest } from "../src/server/files";

const id = crypto.randomUUID();
beforeEach(() => {
  vi.stubEnv("R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("R2_BUCKET", "semigap-study-preview");
  vi.stubEnv("R2_ACCESS_KEY_ID", "fixture");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "fixture");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("preserves a single daily copy across racing saves and rejects stale versions", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  let current: { headers: Headers; body: string } | undefined;
  vi.stubGlobal("fetch", async (req: Request) => {
    expect(new URL(req.url).pathname).toBe(
      "/semigap-study-preview/profiles/" + id + "/automatic.json",
    );
    if (req.method === "PUT") {
      const body = await req.text();
      if (
        current
          ? req.headers.get("if-match") !== current.headers.get("etag")
          : req.headers.get("if-none-match") !== "*"
      )
        return new Response(null, { status: 412 });
      const headers = new Headers(req.headers);
      headers.set("last-modified", new Date().toUTCString());
      headers.set("etag", '"' + crypto.randomUUID() + '"');
      current = { headers, body };
    }
    return current
      ? new Response(req.method === "GET" ? current.body : null, {
          headers: current.headers,
        })
      : new Response(null, { status: 404 });
  });
  const data = newStudyData();
  expect(
    (
      await Promise.all([
        saveAutomatic(id, 1, data),
        saveAutomatic(id, 2, data),
      ])
    ).sort(),
  ).toEqual([false, true]);
  expect(await saveAutomatic(id, 3, data)).toBe(false);
  vi.setSystemTime(Date.now() + 86400000);
  expect(await saveAutomatic(id, 1, data)).toBe(false);
  data.settings.pomodoroMinutes = 38;
  expect(await saveAutomatic(id, 4, data)).toBe(true);
  expect(
    importBackup(await (await objectRequest("GET", id, automatic)).text()),
  ).toEqual(data);
});
it("never treats an unavailable bucket as an empty one", async () => {
  const transport = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", transport);
  await expect(saveAutomatic(id, 1, newStudyData())).rejects.toThrow(
    "Storage unavailable",
  );
  expect(transport).toHaveBeenCalledTimes(1);
});
