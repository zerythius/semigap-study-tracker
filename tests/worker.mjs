import { createServer } from "node:http";
import worker from "../cloudflare/worker.ts";
import { fixture } from "./d1.ts";

const { DB } = fixture();
const env = { DB, SERVICE_SECRET: process.env.SEMIGAP_SERVICE_KEY };
createServer(async (req, res) => {
  const body = [];
  for await (const chunk of req) body.push(chunk);
  const response = await worker.fetch(new Request("http://localhost", {
    method: req.method, headers: req.headers, body: Buffer.concat(body)
  }), env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
}).listen(3399, "127.0.0.1");
