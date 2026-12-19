CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  verifier TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  generation INTEGER NOT NULL DEFAULT 0,
  snapshot TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS attempts (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reset ON attempts(expires);

-- Additive upgrade for the original v2.2 preview. The deployment sets the
-- environment once, independently of the Worker binding.
CREATE TABLE IF NOT EXISTS deployment (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  environment TEXT NOT NULL CHECK(environment IN ('preview','production'))
);
CREATE TABLE IF NOT EXISTS recovery_codes (
  owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
CREATE TRIGGER IF NOT EXISTS revoke_on_password_change
AFTER UPDATE OF verifier ON accounts WHEN OLD.verifier <> NEW.verifier
BEGIN
  DELETE FROM sessions WHERE owner=NEW.id;
  DELETE FROM recovery_codes WHERE owner=NEW.id;
END;

-- Optional email recovery. Pending verification only stores a digest bound
-- to the address and originating session. Never place addresses in snapshots.
CREATE TABLE IF NOT EXISTS account_email (
  owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  verified TEXT,
  verify_hash TEXT,
  verify_until INTEGER,
  reset_hash TEXT,
  reset_until INTEGER
);
CREATE TRIGGER IF NOT EXISTS clear_email_challenges
AFTER UPDATE OF verifier ON accounts WHEN OLD.verifier <> NEW.verifier
BEGIN
  UPDATE account_email SET verify_hash=NULL, verify_until=NULL,
    reset_hash=NULL, reset_until=NULL WHERE owner=NEW.id;
END;
