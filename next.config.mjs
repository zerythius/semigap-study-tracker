import { PHASE_PRODUCTION_BUILD } from "next/constants.js";
import { checkDeployment } from "./cloudflare/check.mjs";

export default async function config(phase) {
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
