import { PHASE_PRODUCTION_BUILD } from "next/constants.js";
import { checkLifecycle, checkWorker } from "./scripts/readiness.mjs";
import { checkDeployment } from "./cloudflare/check.mjs";

export default async function config(phase) {
  if (process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed") {
    const required = [
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      "CLERK_SECRET_KEY",
      "SITE_URL",
      "DATABASE_URL",
    ];
    if (process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled")
      required.push(
        "R2_ACCOUNT_ID",
        "R2_BUCKET",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
      );
    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.SEMIGAP_WORKER_URL ||
      process.env.SEMIGAP_SERVICE_KEY
    )
      throw Error("Use a separate managed preview without legacy bindings.");
    if (required.some((key) => !process.env[key]?.trim()))
      throw Error("Incomplete managed preview configuration.");
    if (
      process.env.SEMIGAP_TEST_MAIL ||
      Boolean(process.env.RESEND_API_KEY) !==
        Boolean(process.env.SEMIGAP_MAIL_FROM)
    )
      throw Error("Configure both Resend settings or leave both unset.");
    if (process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "enabled")
      checkLifecycle(process.env, "preview");
    if (process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "worker")
      checkWorker(process.env);
    const site = new URL(process.env.SITE_URL);
    if (
      site.origin !== process.env.SITE_URL ||
      (site.protocol !== "https:" && site.hostname !== "localhost")
    )
      throw Error("Provide the exact preview origin.");
    return {};
  }
  if (phase !== PHASE_PRODUCTION_BUILD) return {};
  let enabled;
  try {
    enabled = await checkDeployment(process.env);
  } catch {
    if (process.env.VERCEL_ENV !== "preview") {
      throw Error(
        "Cloud configuration check failed. Verify the Worker, service key and D1 deployment marker.",
      );
    }
    console.warn(
      "Cloud unavailable in this preview. Building local-only mode.",
    );
    enabled = false;
  }
  // Only the flag is compiled into the app. A mismatched preview cannot call the API.
  return { env: { SEMIGAP_CLOUD_BUILD: enabled ? "enabled" : "disabled" } };
}
