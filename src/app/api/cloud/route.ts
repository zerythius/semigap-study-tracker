import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { cloudRequest, version } from "../../../domain/cloud";
import { studySchema } from "../../../domain/study";
import { newStudyData } from "../../../domain/defaults";
import { createVerifier, matches } from "../../../server/password";
import type { Operation } from "../../../../cloudflare/worker";

const ttl = 30 * 86400;
const limit = 800_000;
const sha = (input: string) => createHash("sha256").update(input).digest("hex");
const reply = (status: number, data: unknown = {}) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const identity = z.object({ id: z.uuid() });
const row = identity.extend({
  username: z.string(),
  version,
  generation: version,
  snapshot: z.string().nullable(),
});

async function query<T>(command: Operation, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(process.env.SEMIGAP_WORKER_URL!, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.SEMIGAP_SERVICE_KEY,
    },
    body: JSON.stringify(command),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Storage unavailable");
  return schema.parse(await response.json());
}

async function allowed(req: NextRequest, name: string) {
  // Use only the platform-supplied address when deployed on Vercel.
  const address = process.env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for")
    : null;
  const window = 900_000;
  const expires = (Math.floor(Date.now() / window) + 1) * window;
  async function hits(scope: string) {
    const bucket = sha(
      process.env.SEMIGAP_SERVICE_KEY + ":" + scope + ":" + expires,
    );
    return (
      await query(
        { op: "attempt", bucket, expires },
        z.object({ hits: z.int() }),
      )
    ).hits;
  }
  return (
    (await hits("ip:" + (address ?? "local"))) <= 60 &&
    (await hits("user:" + name)) <= 10
  );
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const secure = req.nextUrl.protocol === "https:" || !!process.env.VERCEL;
  const cookie = secure ? "__Host-semigap" : "semigap-dev";
  if (
    origin !== (secure ? "https://" : "http://") + req.headers.get("host") ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("x-semigap") !== "1"
  )
    return reply(403);
  if (!process.env.SEMIGAP_WORKER_URL || !process.env.SEMIGAP_SERVICE_KEY)
    return reply(503, { disabled: true });
  if (Number(req.headers.get("content-length")) > limit) return reply(413);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > limit) return reply(413);
  try {
    const parsed = cloudRequest.safeParse(JSON.parse(raw));
    if (!parsed.success) return reply(400);
    const cmd = parsed.data;
    const token = req.cookies.get(cookie)?.value;
    const digest = sha(token ?? "");
    const options = {
      httpOnly: true,
      secure,
      sameSite: "lax" as const,
      path: "/",
    };
    if (cmd.action === "read") {
      if (!token) return reply(401);
      const result = await query(
        { op: "read", digest, id: cmd.id ?? "", since: cmd.since ?? -1 },
        row.nullable(),
      );
      if (!result || (cmd.id && cmd.id !== result.id)) return reply(401);
      const { id, username, version, generation, snapshot } = result;
      const data =
        cmd.id === id && cmd.since === version
          ? null
          : version === 0
            ? newStudyData()
            : studySchema.parse(JSON.parse(snapshot!));
      return reply(200, {
        account: { id, username },
        version,
        generation,
        data,
      });
    }
    if (cmd.action === "logout") {
      if (token) {
        const deleted = await query(
          { op: "logout", digest, id: cmd.id },
          z.object({ owner: z.uuid() }).nullable(),
        );
        if (!deleted) return reply(401);
      }
      const response = reply(200);
      response.cookies.set(cookie, "", { ...options, maxAge: 0 });
      return response;
    }
    if (cmd.action === "save") {
      if (!token) return reply(401);
      const snapshot = JSON.stringify(cmd.data);
      if (Buffer.byteLength(snapshot) > limit - 128) return reply(413);
      const result = await query(
        {
          op: "save",
          digest,
          id: cmd.id,
          version: cmd.version,
          replace: cmd.replace,
          snapshot,
        },
        z.object({ version }).nullable(),
      );
      if (result) return reply(200, result);
      const active = await query(
        { op: "owner", digest, id: cmd.id },
        z.object({ owner: z.uuid() }).nullable(),
      );
      return reply(active ? 409 : 401);
    }
    const { username, password } = cmd;
    if (!(await allowed(req, username))) return reply(429);
    let id: string;
    if (cmd.action === "register") {
      id = randomUUID();
      const created = await query(
        {
          op: "register",
          id,
          username,
          verifier: await createVerifier(password),
        },
        identity.nullable(),
      );
      if (!created) return reply(409);
    } else {
      const found = await query(
        { op: "credentials", username },
        identity.extend({ verifier: z.string() }).nullable(),
      );
      if (!(await matches(password, found?.verifier)) || !found)
        return reply(401);
      id = found.id;
    }
    const fresh = randomBytes(32).toString("hex");
    await query(
      { op: "issue", digest: sha(fresh), id, expires: Date.now() + ttl * 1000 },
      z.object({ owner: z.uuid() }),
    );
    const response = reply(200);
    response.cookies.set(cookie, fresh, { ...options, maxAge: ttl });
    return response;
  } catch (error) {
    return reply(error instanceof SyntaxError ? 400 : 503);
  }
}
