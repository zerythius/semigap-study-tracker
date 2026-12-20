import { setTimeout as pause } from "node:timers/promises";

const endpoint = "https://semigap-study-tracker.vercel.app/api/health";

export async function monitor(send = fetch, sleep = pause) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await send(endpoint, {
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      if (
        response.status === 200 &&
        response.headers.get("content-type")?.startsWith("application/json") &&
        (await response.json())?.status === "ok"
      )
        return true;
    } catch {
      // Do not print upstream bodies, URLs, or raw exceptions.
    }
    // Wait longer than the server's 15-second probe cache.
    if (attempt < 3) await sleep(20_000);
  }
  return false;
}

if (import.meta.main) {
  if (await monitor()) {
    console.log("Production cloud check passed.");
  } else {
    console.error(
      "Production cloud check failed three times. See docs/operations.md.",
    );
    process.exitCode = 1;
  }
}
