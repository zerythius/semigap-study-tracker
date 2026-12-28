// Offline validation only. A passing result never enables the managed runtime.
export function checkLifecycle(env, stage) {
  const production = stage === "production";
  const required = [
    "CLERK_WEBHOOK_SIGNING_SECRET",
    "CLERK_INSTANCE_ID",
    "SEMIGAP_CLEANUP_SECRET",
    "MAINTENANCE_DATABASE_URL",
    "DATABASE_URL",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_ACCOUNT_ID",
    "SITE_URL",
  ];
  if (
    required.some((k) => !env[k]?.trim()) ||
    env.NEXT_PUBLIC_SEMIGAP_PLATFORM !== "managed" ||
    env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE !== "enabled" ||
    env.NEXT_PUBLIC_SEMIGAP_R2 !== "enabled" ||
    env.R2_BUCKET !== "semigap-study-" + stage ||
    !/^[a-f0-9]{32}$/.test(env.R2_ACCOUNT_ID) ||
    !env.CLERK_INSTANCE_ID.startsWith("ins_") ||
    !env.CLERK_WEBHOOK_SIGNING_SECRET.startsWith("whsec_") ||
    !env.CLERK_SECRET_KEY?.startsWith(production ? "sk_live_" : "sk_test_") ||
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith(
      production ? "pk_live_" : "pk_test_",
    ) ||
    env.SEMIGAP_CLEANUP_SECRET.trim().length < 32 ||
    env.SEMIGAP_SERVICE_KEY ||
    env.SEMIGAP_WORKER_URL ||
    env.SEMIGAP_TEST_MAIL ||
    env.RESEND_API_KEY ||
    env.SEMIGAP_MAIL_FROM ||
    !["simulate", "off"].includes(env.SEMIGAP_RECEIPTS ?? "simulate")
  )
    throw Error("Check lifecycle configuration.");
  try {
    const site = new URL(env.SITE_URL);
    const app = new URL(env.DATABASE_URL),
      jobs = new URL(env.MAINTENANCE_DATABASE_URL);
    if (
      site.origin !== env.SITE_URL ||
      site.protocol !== "https:" ||
      (production &&
        (site.hostname.endsWith(".vercel.app") ||
          !site.hostname.includes("."))) ||
      app.host !== jobs.host ||
      app.pathname !== jobs.pathname ||
      app.username === jobs.username ||
      [app, jobs].some(
        (db) =>
          !["postgres:", "postgresql:"].includes(db.protocol) ||
          !db.hostname.endsWith(".neon.tech") ||
          !db.password ||
          !db.username ||
          db.pathname !== "/semigap" ||
          !["require", "verify-full"].includes(
            db.searchParams.get("sslmode"),
          ) ||
          (production && /preview/i.test(db.username)),
      )
    )
      throw Error();
  } catch {
    throw Error("Check origin and database role separation.");
  }
}
if (import.meta.main) {
  try {
    checkLifecycle(process.env, "production");
    console.log("Configuration shape passed. Production remains locked.");
  } catch {
    console.error(
      "Production settings incomplete or inconsistent. No changes made.",
    );
    process.exitCode = 1;
  }
}

export function checkWorker(env) {
  if (
    env.VERCEL_ENV !== "preview" ||
    env.NEXT_PUBLIC_SEMIGAP_R2 !== "enabled" ||
    env.R2_BUCKET !== "semigap-study-preview" ||
    env.SITE_URL !==
      "https://semigap-study-tracker-git-feat-managed-platform-zeryth.vercel.app" ||
    !env.CLERK_SECRET_KEY?.startsWith("sk_test_") ||
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") ||
    env.MAINTENANCE_DATABASE_URL ||
    env.SEMIGAP_CLEANUP_SECRET ||
    env.CLERK_WEBHOOK_SIGNING_SECRET ||
    env.SEMIGAP_RECEIPTS === "resend"
  )
    throw Error(
      "Use isolated preview credentials and the dedicated lifecycle worker.",
    );
}
