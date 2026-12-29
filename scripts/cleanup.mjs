// Run from a trusted scheduler. The caller cannot select an owner or object.
export async function runCleanup(env, send = fetch) {
  const preview =
    "https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app";
  if (
    env.SITE_URL !== preview ||
    !env.SEMIGAP_CLEANUP_SECRET ||
    env.SEMIGAP_CLEANUP_SECRET.length < 32
  )
    throw Error("Preview configuration required");
  const headers = { Authorization: "Bearer " + env.SEMIGAP_CLEANUP_SECRET };
  if (env.VERCEL_AUTOMATION_BYPASS_SECRET)
    headers["x-vercel-protection-bypass"] = env.VERCEL_AUTOMATION_BYPASS_SECRET;
  for (let i = 0; i < 10; i++) {
    const response = await send(preview + "/api/maintenance", {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(65000),
    });
    if (!response.ok) throw Error("Cleanup failed");
    const { status } = await response.json();
    if (status === "idle") return;
    if (!["pending", "done"].includes(status)) throw Error("Invalid response");
  }
}
if (import.meta.main) {
  try {
    await runCleanup(process.env);
    console.log("Cleanup batch finished.");
  } catch {
    console.error("Cleanup unavailable. Check private deployment and queue.");
    process.exitCode = 1;
  }
}
