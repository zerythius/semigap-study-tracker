// Private service. Each query has a fixed shape, and a session is checked
// inside the same statement that reads or modifies the study snapshot.
type Binding = string | number;
export interface Database {
  prepare(sql: string): {
    bind(...values: Binding[]): { first(): Promise<unknown> };
  };
}
type Env = { DB: Database; SERVICE_SECRET: string };
export type Operation =
  | { op: "attempt"; bucket: string; expires: number }
  | { op: "credentials"; username: string }
  | { op: "register"; username: string; id: string; verifier: string }
  | { op: "issue"; digest: string; id: string; expires: number }
  | { op: "read"; digest: string; since: number; id: string }
  | {
      op: "save";
      digest: string;
      version: number;
      id: string;
      replace: boolean;
      snapshot: string;
    }
  | { op: "owner"; digest: string; id: string }
  | { op: "logout"; digest: string; id: string };

async function execute(db: Database, command: Operation) {
  const first = (sql: string, ...params: Binding[]) =>
    db
      .prepare(sql)
      .bind(...params)
      .first();
  const now = Date.now();
  switch (command.op) {
    case "attempt":
      await first("DELETE FROM attempts WHERE expires <= ?", now);
      await first("DELETE FROM sessions WHERE expires <= ?", now);
      return first(
        `INSERT INTO attempts VALUES (?,1,?)
        ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits`,
        command.bucket,
        command.expires,
      );
    case "credentials":
      return first(
        "SELECT id, verifier FROM accounts WHERE username=?",
        command.username,
      );
    case "register":
      return first(
        `INSERT INTO accounts (id, username, verifier) VALUES (?,?,?)
        ON CONFLICT(username) DO NOTHING RETURNING id`,
        command.id,
        command.username,
        command.verifier,
      );
    case "issue":
      return first(
        "INSERT INTO sessions VALUES (?,?,?) RETURNING owner",
        command.digest,
        command.id,
        command.expires,
      );
    case "read":
      return first(
        `SELECT id, username, version, generation,
        CASE WHEN id=? AND version=? THEN NULL ELSE snapshot END AS snapshot
        FROM accounts JOIN sessions ON owner=id WHERE digest=? AND expires>?`,
        command.id,
        command.since,
        command.digest,
        now,
      );
    case "save":
      return first(
        `UPDATE accounts SET snapshot=?, generation=generation+?, version=version+1
        WHERE id=? AND version=? AND id=(SELECT owner FROM sessions WHERE digest=? AND expires>?)
        RETURNING version`,
        command.snapshot,
        Number(command.replace),
        command.id,
        command.version,
        command.digest,
        now,
      );
    case "owner":
      return first(
        "SELECT owner FROM sessions WHERE digest=? AND owner=? AND expires>?",
        command.digest,
        command.id,
        now,
      );
    case "logout":
      return first(
        "DELETE FROM sessions WHERE digest=? AND owner=? RETURNING owner",
        command.digest,
        command.id,
      );
  }
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (
      request.method !== "POST" ||
      !env.SERVICE_SECRET ||
      request.headers.get("Authorization") !== "Bearer " + env.SERVICE_SECRET
    )
      return new Response(null, { status: 403 });
    try {
      return Response.json(
        await execute(env.DB, (await request.json()) as Operation),
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return new Response(null, { status: 500 });
    }
  },
};
export default worker;
