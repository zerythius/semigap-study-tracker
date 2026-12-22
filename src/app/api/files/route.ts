import { z } from "zod";
import { authenticate } from "../../../server/managed";
import { database } from "../../../server/neon";
import { readBytes } from "../../../server/body";
import { automatic, materialName, objectRequest } from "../../../server/files";
import { maxMaterial, materialSlots } from "../../../domain/material";
import { backupInfo } from "../../../server/backups";
import { mailer, sendBackupReceipt } from "../../../server/mail";
import { studySchema } from "../../../domain/study";
import { report } from "../../../server/monitoring";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const reply = (status: number, data: unknown = {}) =>
  Response.json(data, { status, headers });

export async function POST(req: Request) {
  if (
    process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM !== "managed" ||
    process.env.NEXT_PUBLIC_SEMIGAP_R2 !== "enabled" ||
    process.env.VERCEL_ENV === "production"
  )
    return reply(404);
  if (req.headers.get("x-semigap") !== "1") return reply(403);
  try {
    const session = await authenticate(req);
    if (!session) return reply(401);
    const sql = database();
    const params = new URL(req.url).searchParams;
    const action = params.get("action");
    const [record] =
      action === "backup"
        ? await sql`SELECT id,snapshot FROM study_profiles WHERE clerk_id=${session.owner}`
        : await sql`SELECT id FROM study_profiles WHERE clerk_id=${session.owner}`;
    if (!record || record.id !== req.headers.get("x-profile"))
      return reply(403);
    const id = z.uuid().parse(record.id);
    if (action === "backups") {
      const [manual, auto] = await Promise.all([
        backupInfo(id),
        backupInfo(id, automatic),
      ]);
      return reply(200, {
        manual: manual?.savedAt ?? null,
        automatic: auto?.savedAt ?? null,
        receipts: !!mailer(),
      });
    }
    if (action === "list") {
      const files =
        await sql`SELECT id,name FROM study_files WHERE profile_id=${id} ORDER BY created_at DESC`;
      return reply(200, { files });
    }
    if (action === "backup") {
      const data = studySchema.parse(record.snapshot);
      await objectRequest(
        "PUT",
        id,
        undefined,
        Buffer.from(JSON.stringify(data)),
      );
      let sent = false;
      if (params.get("notify") === "1" && mailer()) {
        try {
          const user = await session.client.users.getUser(session.owner);
          const address = user.primaryEmailAddress;
          if (address?.verification?.status === "verified") {
            const [allowed] =
              await sql`UPDATE study_profiles SET receipt_at=now() WHERE id=${id} AND (receipt_at IS NULL OR receipt_at<now()-interval '1 hour') RETURNING id`;
            if (allowed) sent = await sendBackupReceipt(address.emailAddress);
          }
        } catch {
          report({ event: "mail_delivery_failed" });
        }
      }
      return reply(200, { sent });
    }
    if (action === "upload") {
      if (Number(req.headers.get("content-length")) > maxMaterial)
        return reply(413);
      const bytes = await readBytes(req, maxMaterial);
      if (!bytes) return reply(413);
      let filename;
      try {
        filename = decodeURIComponent(req.headers.get("x-file-name") ?? "");
      } catch {
        return reply(400);
      }
      const name = materialName(filename, bytes);
      if (!name) return reply(400);
      // Reject full profiles before writing. Recheck atomically when publishing
      // so readers never see an in-flight PUT, even on a second device.
      const [usage] =
        await sql`SELECT count(*)::int AS used FROM study_files WHERE profile_id=${id}`;
      if (usage.used >= materialSlots) return reply(409);
      const file = crypto.randomUUID();
      const discard = async () => {
        try {
          await objectRequest("DELETE", id, file);
        } catch {
          report({ event: "material_cleanup_failed" });
        }
      };
      try {
        await objectRequest("PUT", id, file, bytes);
      } catch (error) {
        // Even a timed-out PUT may have reached storage.
        await discard();
        throw error;
      }
      let published;
      try {
        [published] =
          await database()`INSERT INTO study_files(profile_id,id,slot,name)
 SELECT ${id},${file},s,${name} FROM generate_series(1,${materialSlots}::int) AS s
 WHERE NOT EXISTS(SELECT 1 FROM study_files WHERE profile_id=${id} AND slot=s)
 ORDER BY s LIMIT 1 ON CONFLICT DO NOTHING RETURNING id`;
      } catch (error) {
        // A lost SQL acknowledgement is ambiguous. Never delete a committed file.
        const [existing] =
          await database()`SELECT id FROM study_files WHERE profile_id=${id} AND id=${file}`;
        if (!existing) {
          await discard();
          throw error;
        }
        published = existing;
      }
      if (!published) {
        await discard();
        return reply(409);
      }
      return reply(201, { id: file, name });
    }
    if (action !== "download" && action !== "remove") return reply(400);
    const file = params.get("id") ?? undefined;
    if (file !== undefined && !z.uuid().safeParse(file).success)
      return reply(400);
    if (file !== undefined) {
      const [owned] =
        await sql`SELECT id FROM study_files WHERE profile_id=${id} AND id=${file}`;
      if (!owned) return reply(404);
    }
    if (action === "remove") {
      if (!file) return reply(400);
      await objectRequest("DELETE", id, file);
      await database()`DELETE FROM study_files WHERE profile_id=${id} AND id=${file}`;
      return reply(200);
    }
    const source = params.get("source");
    if (source !== null && (file || source !== "automatic")) return reply(400);
    const r = await objectRequest(
      "GET",
      id,
      source === "automatic" ? automatic : file,
    );
    if (!r.ok) return reply(404);
    return new Response(r.body, {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
      },
    });
  } catch {
    report({ event: "file_request_failed" });
    return reply(503);
  }
}
