// Private service. Each query has a fixed shape, and a session is checked
// inside the same statement that reads or modifies the study snapshot.
type Binding = string | number;
export interface Database {
  prepare(sql: string): {
    bind(...values: Binding[]): { first(): Promise<unknown> };
  };
}
type Env = { DB: Database; SERVICE_SECRET: string };
type Access = { id: string; digest: string };
type Challenge = { codeHash: string; expires: number };
export type Operation =
  | ({ op: "emailInfo" } & Access)
  | ({ op: "verifyStart"; verifier: string } & Access & Challenge)
  | ({ op: "verifyFinish"; email: string; codeHash: string } & Access)
  | ({ op: "emailRemove"; verifier: string } & Access)
  | ({ op: "emailStart"; username: string; email: string } & Challenge)
  | { op: "emailFinish"; username: string; codeHash: string; verifier: string }
  | { op: "ready" }
  | { op: "authorize"; digest: string; id: string }
  | {
      op: "rotate";
      digest: string;
      id: string;
      verifier: string;
      codeHash: string;
      expires: number;
    }
  | { op: "reset"; username: string; codeHash: string; verifier: string }
  | {
      op: "delete";
      digest: string;
      id: string;
      verifier: string;
      username: string;
    }
  | { op: "attempt"; bucket: string; expires: number }
  | { op: "credentials"; username: string }
  | { op: "register"; username: string; id: string; verifier: string }
  | {
      op: "issue";
      verifier: string;
      digest: string;
      id: string;
      expires: number;
    }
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
    case "ready":
      return first(`SELECT environment AS stage, 2 AS protocol,
        EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='clear_email_challenges') AND
        EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='account_email') AS email
        FROM deployment
        WHERE singleton=1 AND EXISTS (SELECT 1 FROM sqlite_master
          WHERE type='trigger' AND name='revoke_on_password_change')
        AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='recovery_codes')`);
    case "emailInfo":
      return first(
        `SELECT verified FROM sessions LEFT JOIN account_email USING(owner)
        WHERE owner=? AND digest=? AND expires>?`,
        command.id,
        command.digest,
        now,
      );
    case "verifyStart":
      return first(
        `INSERT INTO account_email(owner,verify_hash,verify_until)
        SELECT id,?,? FROM accounts JOIN sessions ON owner=id
        WHERE id=? AND digest=? AND expires>? AND verifier=?
        ON CONFLICT(owner) DO UPDATE SET verify_hash=excluded.verify_hash,verify_until=excluded.verify_until
        RETURNING owner`,
        command.codeHash,
        command.expires,
        command.id,
        command.digest,
        now,
        command.verifier,
      );
    case "verifyFinish":
      return first(
        `UPDATE account_email SET verified=?,verify_hash=NULL,verify_until=NULL,
        reset_hash=NULL,reset_until=NULL WHERE owner=? AND verify_hash=? AND verify_until>?
        AND owner=(SELECT owner FROM sessions WHERE digest=? AND expires>?) RETURNING owner`,
        command.email,
        command.id,
        command.codeHash,
        now,
        command.digest,
        now,
      );
    case "emailRemove":
      return first(
        `DELETE FROM account_email WHERE owner=(
        SELECT id FROM accounts JOIN sessions ON id=owner WHERE id=? AND digest=? AND expires>? AND verifier=?
        ) RETURNING owner`,
        command.id,
        command.digest,
        now,
        command.verifier,
      );
    case "emailStart":
      return first(
        `UPDATE account_email SET reset_hash=?,reset_until=?
        WHERE verified=? AND owner=(SELECT id FROM accounts WHERE username=?) RETURNING verified`,
        command.codeHash,
        command.expires,
        command.email,
        command.username,
      );
    case "emailFinish":
      return first(
        `UPDATE accounts SET verifier=? WHERE username=? AND id=(
        SELECT owner FROM account_email WHERE verified IS NOT NULL AND reset_hash=? AND reset_until>?
        ) RETURNING id`,
        command.verifier,
        command.username,
        command.codeHash,
        now,
      );
    case "authorize":
      return first(
        `SELECT id, username, verifier FROM accounts JOIN sessions ON owner=id
        WHERE id=? AND digest=? AND expires>?`,
        command.id,
        command.digest,
        now,
      );
    case "rotate":
      return first(
        `INSERT INTO recovery_codes(owner, digest, expires)
        SELECT id, ?, ? FROM accounts JOIN sessions ON owner=id
        WHERE id=? AND verifier=? AND digest=? AND sessions.expires>?
        ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest, expires=excluded.expires
        RETURNING owner`,
        command.codeHash,
        command.expires,
        command.id,
        command.verifier,
        command.digest,
        now,
      );
    case "reset":
      // The trigger consumes the code and revokes all sessions in this same statement.
      return first(
        `UPDATE accounts SET verifier=? WHERE username=? AND id=(
        SELECT owner FROM recovery_codes WHERE digest=? AND expires>?
      ) RETURNING id`,
        command.verifier,
        command.username,
        command.codeHash,
        now,
      );
    case "delete":
      return first(
        `DELETE FROM accounts WHERE id=? AND username=? AND verifier=?
        AND id=(SELECT owner FROM sessions WHERE digest=? AND expires>?) RETURNING id`,
        command.id,
        command.username,
        command.verifier,
        command.digest,
        now,
      );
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
        `INSERT INTO sessions(digest,owner,expires)
        SELECT ?, id, ? FROM accounts WHERE id=? AND verifier=? RETURNING owner`,
        command.digest,
        command.expires,
        command.id,
        command.verifier,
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
