import { expect, test, vi } from "vitest";
import { monitor } from "../scripts/monitor.mjs";

test("the production monitor retries past the probe cache and stops at recovery", async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce(
      Response.json({ status: "unavailable" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json({ status: "ok" }));
  const sleep = vi.fn();
  expect(await monitor(send, sleep)).toBe(true);
  expect(sleep.mock.calls).toEqual([[20000], [20000]]);
  expect(send).toHaveBeenCalledWith(
    "https://semigap-study-tracker.vercel.app/api/health",
    { redirect: "error", signal: expect.any(AbortSignal), cache: "no-store" },
  );
});

test("local builds, HTML pages and error responses cannot pass the production check", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status: "local" }))
    .mockResolvedValueOnce(new Response("<html>Login</html>"))
    .mockResolvedValueOnce(Response.json({ status: "ok" }, { status: 503 }));
  expect(await monitor(send, vi.fn())).toBe(false);
  expect(send).toHaveBeenCalledTimes(3);
});
