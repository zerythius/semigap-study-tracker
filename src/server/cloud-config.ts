// This flag is set at build time. Only server code reads the service settings.
export function cloudEnabled() {
  return (
    process.env.SEMIGAP_CLOUD_BUILD !== "disabled" &&
    Boolean(process.env.SEMIGAP_WORKER_URL && process.env.SEMIGAP_SERVICE_KEY)
  );
}
