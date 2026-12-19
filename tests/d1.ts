import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database } from "../cloudflare/worker";

export function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("cloudflare/schema.sql", "utf8"));
  const DB: Database = {
    prepare: (sql) => ({
      bind: (...params) => ({
        first: async () => db.prepare(sql).get(...params) ?? null,
      }),
    }),
  };
  return { db, DB };
}
