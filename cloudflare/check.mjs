// Do not print the endpoint, credential, or response body in build logs.
export async function checkDeployment(env, send = fetch) {
  const {
    SEMIGAP_WORKER_URL: url,
    SEMIGAP_SERVICE_KEY: key,
    VERCEL_ENV: stage,
  } = env;
  const deployed = stage === "preview" || stage === "production";
  if (!url && !key && stage !== "production") return false;
  if (!url || !key) throw Error("Both cloud settings are required.");
  if (!deployed && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url)) return true;
  if (
    url.replace(/\/$/, "") !==
      `https://semigap-sync-${stage}.zerythius.workers.dev` ||
    !/^[A-Za-z0-9_-]{43,128}={0,2}$/.test(key)
  )
    throw Error("Invalid cloud configuration.");
  if (!deployed)
    throw Error("Use the local fixture or select a deployment stage.");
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
  if (result?.protocol !== 2 || result.stage !== stage)
    throw Error("D1 stage or schema mismatch.");
  return true;
}
