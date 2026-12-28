import { checkDeployment } from "../../cloudflare/check.mjs";
import { cloudEnabled } from "./cloud-config";
import { report } from "./monitoring";

type Health = "ok" | "local" | "unavailable";

async function probe(): Promise<Health> {
  if (!cloudEnabled()) {
    if (
      process.env.VERCEL_ENV !== "production" &&
      process.env.SEMIGAP_CLOUD_BUILD !== "enabled"
    )
      return "local";
  } else {
    try {
      if (process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed") {
        const { database } = await import("./neon");
        await database()`SELECT id, version, generation, snapshot, clerk_id FROM study_profiles LIMIT 0`;
        if (process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled")
          await database()`SELECT profile_id,id,slot,name FROM study_files LIMIT 0`;
        const { checkServices } = await import("./services");
        await checkServices();
        return "ok";
      }
      if (await checkDeployment(process.env, fetch, true)) return "ok";
    } catch {
      // A transport error may contain the private service URL.
    }
  }
  report({ event: "health_unavailable" });
  return "unavailable";
}

// One in-flight probe per warm instance. Bound repeat traffic, even on failure.
export function createHealthCheck() {
  let check: Promise<Health> | undefined;
  let expires = 0;
  return () => {
    if (!check || Date.now() >= expires) {
      expires = Infinity;
      check = probe().finally(() => {
        expires = Date.now() + 15_000;
      });
    }
    return check;
  };
}
