import { report } from "../../../server/monitoring";
import { cloudEnabled } from "../../../server/cloud-config";
import { after, NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { deliver, emailChallenge, mailer } from "../../../server/mail";
import { cloudRequest, version, emailAddress, type CloudRequest } from "../../../domain/cloud";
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
const verificationHash = (session: string, email: string, code: string) =>
  sha(JSON.stringify(["verify", session, email, code]));
const ownerRow = z.object({ owner: z.uuid() }).nullable();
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

async function issueRecovery(guard: { id: string; digest: string; verifier: string }) {
  const code = randomBytes(16).toString("hex");
  const expires = Date.now() + 365 * 86400_000;
  const created = await query(
    { op: "rotate", ...guard, codeHash: sha(code), expires },
    ownerRow,
  );
  return created ? { code: code.match(/.{4}/g)!.join("-"), expires } : null;
}

async function allowed(req: NextRequest, name: string, destination?: string) {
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
    (await hits("user:" + name)) <= 10 &&
    (!destination ||
      ((await hits("mail:" + destination)) <= 5 &&
        (await hits("send:" + name)) <= 3))
  );
}

// Enforce the byte budget even when the client streams a body without Content-Length.
async function readBounded(req: NextRequest) {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size).toString("utf8");
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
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
  if (!cloudEnabled()) return reply(503, { disabled: true });
  if (Number(req.headers.get("content-length")) > limit) return reply(413);
  let action: CloudRequest["action"] | "unknown" = "unknown";
  try {
    const raw = await readBounded(req);
    if (raw === null) return reply(413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply(400);
    }
    const parsed = cloudRequest.safeParse(input);
    if (!parsed.success) return reply(400);
    const cmd = parsed.data;
    action = cmd.action;
    const token = req.cookies.get(cookie)?.value;
    const digest = sha(token ?? "");
    const options = {
      httpOnly: true,
      secure,
      sameSite: "lax" as const,
      path: "/",
    };
    if (cmd.action === "emailInfo") {
      if (!mailer()) return reply(200, { enabled: false });
      if (!cmd.id) return reply(200, { enabled: true });
      if (!token) return reply(401);
      const result = await query(
        { op: "emailInfo", id: cmd.id, digest },
        z.object({ verified: emailAddress.nullable() }).nullable(),
      );
      return result
        ? reply(200, { enabled: true, verified: result.verified })
        : reply(401);
    }
    if (cmd.action === "emailStart") {
      const config = mailer();
      if (!config) return reply(503);
      if (!(await allowed(req, "recover:" + cmd.username, cmd.email)))
        return reply(429);
      // Do the account lookup and delivery out of the public response path.
      after(async () => {
        try {
          const { code, expires } = emailChallenge();
          const result = await query(
            {
              op: "emailStart",
              username: cmd.username,
              email: cmd.email,
              codeHash: sha("reset:" + cmd.username + ":" + code),
              expires,
            },
            z.object({ verified: emailAddress }).nullable(),
          );
          if (result) await deliver(config, result.verified, code, "reset");
        } catch {
          report({ event: "mail_delivery_failed" });
        }
      });
      return reply(202);
    }
    if (cmd.action === "emailFinish") {
      if (!mailer()) return reply(503);
      if (!(await allowed(req, "redeem:" + cmd.username))) return reply(429);
      const result = await query(
        {
          op: "emailFinish",
          username: cmd.username,
          verifier: await createVerifier(cmd.password),
          codeHash: sha("reset:" + cmd.username + ":" + cmd.code),
        },
        identity.nullable(),
      );
      return reply(result ? 200 : 401);
    }
    if (cmd.action === "verifyFinish") {
      if (!mailer()) return reply(503);
      if (!token) return reply(401);
      if (!(await allowed(req, "verify:" + cmd.id))) return reply(429);
      const result = await query(
        {
          op: "verifyFinish",
          id: cmd.id,
          digest,
          email: cmd.email,
          codeHash: verificationHash(digest, cmd.email, cmd.code),
        },
        ownerRow,
      );
      return reply(result ? 200 : 401);
    }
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
          ownerRow,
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
      const active = await query({ op: "owner", digest, id: cmd.id }, ownerRow);
      return reply(active ? 409 : 401);
    }
    if (
      cmd.action === "rotate" ||
      cmd.action === "delete" ||
      cmd.action === "verifyStart" ||
      cmd.action === "emailRemove"
    ) {
      if (!token) return reply(401);
      const owner = await query(
        { op: "authorize", id: cmd.id, digest },
        identity
          .extend({ username: z.string(), verifier: z.string() })
          .nullable(),
      );
      if (!owner) return reply(401);
      if (
        !(await allowed(
          req,
          owner.username,
          cmd.action === "verifyStart" ? cmd.email : undefined,
        ))
      )
        return reply(429);
      if (!(await matches(cmd.password, owner.verifier))) return reply(401);
      const guard = { id: owner.id, digest, verifier: owner.verifier };
      if (cmd.action === "emailRemove") {
        const removed = await query({ op: "emailRemove", ...guard }, ownerRow);
        return reply(removed ? 200 : 401);
      }
      if (cmd.action === "verifyStart") {
        const config = mailer();
        if (!config) return reply(503);
        const { code, expires } = emailChallenge();
        const created = await query(
          {
            op: "verifyStart",
            ...guard,
            expires,
            codeHash: verificationHash(digest, cmd.email, code),
          },
          ownerRow,
        );
        if (!created) return reply(401);
        await deliver(config, cmd.email, code, "verify");
        return reply(200);
      }
      if (cmd.action === "rotate") {
        const recovery = await issueRecovery(guard);
        return recovery ? reply(200, recovery) : reply(401);
      }
      const removed = await query(
        { op: "delete", ...guard, username: cmd.username },
        identity.nullable(),
      );
      if (!removed) return reply(401);
      const response = reply(200);
      response.cookies.set(cookie, "", { ...options, maxAge: 0 });
      return response;
    }
    const { username, password } = cmd;
    if (!(await allowed(req, username))) return reply(429);
    if (cmd.action === "reset") {
      const updated = await query(
        {
          op: "reset",
          username,
          codeHash: sha(cmd.code),
          verifier: await createVerifier(password),
        },
        identity.nullable(),
      );
      return reply(updated ? 200 : 401);
    }
    let id: string;
    let verifier: string;
    if (cmd.action === "register") {
      id = randomUUID();
      verifier = await createVerifier(password);
      const created = await query(
        {
          op: "register",
          id,
          username,
          verifier,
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
      verifier = found.verifier;
    }
    const fresh = randomBytes(32).toString("hex");
    const issued = await query(
      {
        op: "issue",
        digest: sha(fresh),
        id,
        verifier,
        expires: Date.now() + ttl * 1000,
      },
      ownerRow,
    );
    if (!issued) return reply(401);
    // Registration already succeeded. Keep the session if code issuance fails.
    const registration = cmd.action === "register"
      ? {
          id,
          recovery: await issueRecovery({ id, digest: sha(fresh), verifier })
            .catch(() => null),
        }
      : {};
    const response = reply(200, registration);
    response.cookies.set(cookie, fresh, { ...options, maxAge: ttl });
    return response;
  } catch (error) {
    report({
      event: "cloud_failure",
      action,
      timeout: error instanceof Error && error.name === "TimeoutError",
    });
    return reply(503);
  }
}
