import { createServer } from "node:http";
import worker from "../cloudflare/worker.ts";
import { fixture } from "./d1.ts";

const { DB, db } = fixture();
db.exec("INSERT INTO deployment VALUES (1, 'preview')");
const env = { DB, SERVICE_SECRET: process.env.SEMIGAP_SERVICE_KEY };
// An in-memory inbox strictly for the loopback test fixture. It never forwards mail.
const inbox = new Map();
createServer(async (req, res) => {
  const body = [];
  for await (const chunk of req) body.push(chunk);
  if (req.url === "/mail" && req.method === "POST") {
    const mail = JSON.parse(Buffer.concat(body).toString());
    if (req.headers.authorization || !mail.to[0].endsWith("@example.test")) {
      res.writeHead(400);
      return res.end();
    }
    inbox.set(mail.to[0], mail);
    return res.end("{}");
  }
  if (req.url.startsWith("/inbox/") && req.method === "GET") {
    const address = decodeURIComponent(req.url.slice(7));
    const mail = inbox.get(address);
    inbox.delete(address);
    return res.end(JSON.stringify(mail ?? null));
  }
  const response = await worker.fetch(
    new Request("http://localhost", {
      method: req.method,
      headers: req.headers,
      body: Buffer.concat(body),
    }),
    env,
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
}).listen(3399, "127.0.0.1");
