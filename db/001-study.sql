-- Apply only to the separate Neon preview branch using a migration role.
BEGIN;
CREATE TABLE IF NOT EXISTS study_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_id text NOT NULL UNIQUE,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  generation integer NOT NULL DEFAULT 0 CHECK (generation BETWEEN 0 AND version),
  receipt_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON study_profiles FROM PUBLIC;
CREATE TABLE IF NOT EXISTS study_files (
  profile_id uuid REFERENCES study_profiles(id) ON DELETE CASCADE NOT NULL,
  id uuid PRIMARY KEY,
  slot smallint NOT NULL CHECK(slot BETWEEN 1 AND 20),
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(profile_id,slot)
);
REVOKE ALL ON study_files FROM PUBLIC;
COMMIT;
