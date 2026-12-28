import { neon } from "@neondatabase/serverless";
import { z } from "zod";
import { newStudyData } from "../domain/defaults";
import { version, type CloudRequest } from "../domain/cloud";
import { studySchema } from "../domain/study";

const profile = z.object({
  id: z.uuid(),
  version,
  generation: version,
  snapshot: studySchema,
});
export function database(url = process.env.DATABASE_URL!) {
  return neon(url, {
    fetchOptions: { signal: AbortSignal.timeout(8000), cache: "no-store" },
  });
}

// Identity comes from Clerk. The client UUID is only a stale-account guard.
export async function syncProfile(
  owner: string,
  cmd: CloudRequest,
  sql = database(),
) {
  if (cmd.action === "read") {
    const find = () =>
      sql`SELECT id, version, generation, snapshot FROM study_profiles WHERE clerk_id=${owner}`;
    let [record] = await find();
    if (!record && !cmd.id) {
      await sql`INSERT INTO study_profiles (clerk_id,snapshot) VALUES (${owner},${JSON.stringify(newStudyData())}::jsonb) ON CONFLICT (clerk_id) DO NOTHING`;
      [record] = await find();
    }
    if (!record || (cmd.id && cmd.id !== record.id)) return { status: 401 };
    const row = profile.parse(record);
    return {
      status: 200,
      body: {
        account: { id: row.id, username: "pelajar_" + row.id.slice(0, 8) },
        version: row.version,
        generation: row.generation,
        data: cmd.since === row.version ? null : row.snapshot,
      },
    };
  }
  if (cmd.action === "save") {
    const [result] =
      await sql`UPDATE study_profiles SET snapshot=${JSON.stringify(cmd.data)}::jsonb,version=version+1,generation=generation+${Number(cmd.replace)},updated_at=now() WHERE clerk_id=${owner} AND id=${cmd.id} AND version=${cmd.version} RETURNING version`;
    return result
      ? { status: 200, body: { version: version.parse(result.version) } }
      : { status: 409 };
  }
  return { status: 400 };
}
