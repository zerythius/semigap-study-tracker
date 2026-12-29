import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("fails readiness on stale heartbeats and overdue work without exposing the queue", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE semigap_preview; CREATE ROLE semigap_jobs;");
    for (const name of ["001-study", "002-lifecycle", "003-preview-worker"])
      await db.exec(readFileSync("db/" + name + ".sql", "utf8"));
    await db.exec(`INSERT INTO study_binding(instance_id,bucket,stage)
      VALUES ('ins_test','semigap-study-preview','preview')`);
    async function ready() {
      await db.exec("SET ROLE semigap_preview");
      const result = await db.query<{ ready: boolean }>(
        "SELECT study_worker_ready() AS ready",
      );
      await db.exec("RESET ROLE");
      return result.rows[0].ready;
    }
    expect(await ready()).toBe(false);
    await db.exec("UPDATE study_binding SET worker_at=now()-interval '21 minutes'");
    expect(await ready()).toBe(false);
    await db.exec("UPDATE study_binding SET worker_at=now()");
    expect(await ready()).toBe(true);
    await db.exec(`INSERT INTO study_deletions(identity_digest,profile_id,requested_at)
      VALUES ('test',gen_random_uuid(),now()-interval '61 minutes')`);
    expect(await ready()).toBe(false);
    await db.exec("UPDATE study_deletions SET profile_id=NULL");
    expect(await ready()).toBe(true);
    await db.exec("SET ROLE semigap_preview");
    await expect(db.query("SELECT * FROM study_deletions")).rejects.toThrow(/permission denied/);
  } finally {
    await db.close();
  }
}, 30000);
