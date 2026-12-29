// Export a local/demo-only site without shipping Vercel routes or credentials.
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const stage = await mkdtemp(resolve(".pages-"));
try {
  for (const item of [
    "src",
    "public",
    "package.json",
    "tsconfig.json",
    "postcss.config.mjs",
  ]) {
    await cp(item, stage + "/" + item, {
      recursive: true,
      filter: (p) =>
        !["src/app/api", "src/instrumentation.ts", "src/server"].includes(p),
    });
  }
  await cp("src/server/cloud-config.ts", stage + "/src/server/cloud-config.ts");
  await writeFile(
    stage + "/next.config.mjs",
    'export default {output:"export",trailingSlash:true};',
  );
  execFileSync(
    process.execPath,
    [resolve("node_modules/next/dist/bin/next"), "build", "--webpack"],
    {
      cwd: stage,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_SEMIGAP_PLATFORM: "local",
        SITE_URL:
          process.env.PAGES_SITE_URL ||
          "https://semigap-study-tracker.vercel.app",
      },
    },
  );
  await rm("out", { force: true, recursive: true });
  await cp(stage + "/out", "out", { recursive: true });
} finally {
  await rm(stage, { recursive: true, force: true });
}
