import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

export async function buildWorker({ distDir }) {
  const routes = ["/", "/focus", "/schedule", "/sessions", "/settings"];
  const assets = (await readdir(join(distDir, "static"), { recursive: true }))
    .filter((file) => /\.(js|css|woff2)$/.test(file))
    .map((file) => "/_next/static/" + file.replaceAll("\\", "/"))
    .sort();
  if (!assets.length) throw Error("Missing static assets");
  assets.push(
    "/ridge.svg",
    "/semigap-180.png",
    "/semigap-192.png",
    "/semigap-512.png",
    "/manifest.webmanifest",
  );
  const worker = await readFile("scripts/offline-worker.js", "utf8");
  const payload = JSON.stringify({
    routes,
    assets,
    preview: process.env.VERCEL_ENV === "preview",
  });
  const hash = createHash("sha256")
    .update(payload)
    .update(worker)
    .digest("hex")
    .slice(0, 20);
  await writeFile(
    "public/sw.js",
    'const version = "' +
      hash +
      '";\nconst bundle = ' +
      payload +
      ";\n" +
      worker,
  );
}
