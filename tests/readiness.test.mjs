import { expect, it, vi } from "vitest";
import { checkLifecycle } from "../scripts/readiness.mjs";
import { runCleanup } from "../scripts/cleanup.mjs";
const env = {
  SITE_URL: "https://study.example.test",
  DATABASE_URL: "postgres://app:fixture@mock.neon.tech/semigap?sslmode=require",
  MAINTENANCE_DATABASE_URL:
    "postgres://jobs:fixture@mock.neon.tech/semigap?sslmode=require",
  NEXT_PUBLIC_SEMIGAP_PLATFORM: "managed",
  NEXT_PUBLIC_SEMIGAP_R2: "enabled",
  NEXT_PUBLIC_ACCOUNT_LIFECYCLE: "enabled",
  CLERK_SECRET_KEY: "sk_live_fixture",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_fixture",
  CLERK_INSTANCE_ID: "ins_fixture",
  CLERK_WEBHOOK_SIGNING_SECRET: "whsec_fixture",
  SEMIGAP_CLEANUP_SECRET: "x".repeat(40),
  R2_BUCKET: "semigap-study-production",
  R2_ACCOUNT_ID: "a".repeat(32),
  R2_ACCESS_KEY_ID: "fixture",
  R2_SECRET_ACCESS_KEY: "fixture",
};
it("validates future settings offline and rejects mixed deployments", () => {
  expect(() => checkLifecycle(env, "production")).not.toThrow();
  for (const patch of [
    { SITE_URL: "https://semigap.vercel.app" },
    { CLERK_SECRET_KEY: "sk_test_fixture" },
    { SEMIGAP_CLEANUP_SECRET: "" },
    { R2_BUCKET: "semigap-study-preview" },
    { MAINTENANCE_DATABASE_URL: env.DATABASE_URL },
    { SEMIGAP_WORKER_URL: "legacy" },
    { SEMIGAP_RECEIPTS: "resend" },
    { DATABASE_URL: "invalid" },
  ]) {
    expect(() => checkLifecycle({ ...env, ...patch }, "production")).toThrow();
  }
});
it("never sends a job credential to an arbitrary URL and bounds each batch", async () => {
  const send = vi.fn(async () => Response.json({ status: "pending" }));
  await expect(runCleanup(env, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  const preview = {
    ...env,
    SITE_URL:
      "https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app",
  };
  await runCleanup(preview, send);
  expect(send).toHaveBeenCalledTimes(10);
  expect(send).toHaveBeenCalledWith(
    preview.SITE_URL + "/api/maintenance",
    expect.objectContaining({ method: "POST", redirect: "error" }),
  );
  send.mockResolvedValueOnce(Response.json({ status: "idle" }));
  await runCleanup(preview, send);
  expect(send).toHaveBeenCalledTimes(11);
});
