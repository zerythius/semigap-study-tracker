import { z } from "zod";
// Do not print the endpoint, credential, or response body in build logs.
export async function checkDeployment(env, send = fetch, probeLocal = false) {
  const {
    SEMIGAP_WORKER_URL: url,
    SEMIGAP_SERVICE_KEY: key,
    VERCEL_ENV: stage,
  } = env;
  const mail = Boolean(env.RESEND_API_KEY || env.SEMIGAP_MAIL_FROM);
  if (
    mail &&
    (!env.RESEND_API_KEY?.trim() ||
      !z.email().max(254).safeParse(env.SEMIGAP_MAIL_FROM?.trim()).success)
  )
    throw Error("Incomplete mail settings.");
  if (env.SEMIGAP_TEST_MAIL && (stage || env.VERCEL))
    throw Error("Simulated mail is local only.");
  const deployed = stage === "preview" || stage === "production";
  if (!url && !key && stage !== "production") return false;
  if (!url || !key) throw Error("Both cloud settings are required.");
  const fixture =
    !stage && !env.VERCEL && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url);
  // The test Worker starts after next build. Runtime checks always contact it.
  if (fixture && !probeLocal) return true;
  if (
    !fixture &&
    (!deployed ||
      url.replace(/\/$/, "") !==
        `https://semigap-sync-${stage}.zerythius.workers.dev` ||
      !/^[A-Za-z0-9_-]{43,128}={0,2}$/.test(key))
  )
    throw Error("Invalid cloud configuration.");
  const response = await send(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op: "ready" }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("D1 readiness check failed.");
  const result = await response.json();
  if (
    result?.protocol !== 2 ||
    result.stage !== (fixture ? "preview" : stage) ||
    (mail && result.email !== 1)
  )
    throw Error("D1 stage or schema mismatch.");
  return true;
}
