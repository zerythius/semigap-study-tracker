import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Only pre-rendered, anonymous pages are eligible. Fail the build if a route
// becomes dynamic instead of accidentally caching a live account response.
const routes = ["/", "/focus", "/schedule", "/sessions", "/settings"];
const pages = {};
for (const route of routes) {
  const name = route === "/" ? "/index" : route;
  pages[route] = await readFile(".next/server/app" + name + ".html", "utf8");
}
const assets = (await readdir(".next/static", { recursive: true }))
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
const payload = JSON.stringify({ pages, assets });
const hash = createHash("sha256")
  .update(payload)
  .update(worker)
  .digest("hex")
  .slice(0, 20);
await writeFile(
  "public/sw.js",
  'const version = "' + hash + '";\nconst bundle = ' + payload + ";\n" + worker,
);
