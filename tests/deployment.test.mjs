import { expect, test, vi } from "vitest";
import { checkDeployment } from "../cloudflare/check.mjs";
const env = {
  VERCEL_ENV: "production",
  SEMIGAP_WORKER_URL: "https://semigap-sync-production.zerythius.workers.dev",
  SEMIGAP_SERVICE_KEY: "1".repeat(64),
};
test("permits a local build but refuses incomplete or untrusted deployments before contacting a Worker", async () => {
  const send = vi.fn();
  expect(await checkDeployment({}, send)).toBe(false);
  for (const bad of [
    { VERCEL_ENV: "production" },
    { ...env, SEMIGAP_SERVICE_KEY: "short" },
    { ...env, SEMIGAP_WORKER_URL: "http://127.0.0.1:3399" },
    { ...env, SEMIGAP_WORKER_URL: env.SEMIGAP_WORKER_URL + ".example" },
  ])
    await expect(checkDeployment(bad, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
test("the stage marker and Worker protocol must both match", async () => {
  const ready =
    (stage, protocol = 2) =>
    async () =>
      Response.json({ stage, protocol });
  await expect(checkDeployment(env, ready("preview"))).rejects.toThrow();
  await expect(
    checkDeployment(
      {
        ...env,
        VERCEL_ENV: "preview",
        SEMIGAP_WORKER_URL: env.SEMIGAP_WORKER_URL.replace(
          "production",
          "preview",
        ),
      },
      ready("production"),
    ),
  ).rejects.toThrow();
  await expect(checkDeployment(env, ready("production", 1))).rejects.toThrow();
  expect(await checkDeployment(env, ready("production"))).toBe(true);
});
