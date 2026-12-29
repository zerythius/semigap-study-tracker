-- Run as migration owner, never as the application role.
BEGIN;
CREATE TABLE IF NOT EXISTS public.study_binding (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  instance_id text NOT NULL,
  bucket text NOT NULL,
  stage text NOT NULL CHECK(stage IN ('preview','production'))
);
CREATE TABLE IF NOT EXISTS public.study_deletions (
  identity_digest bytea PRIMARY KEY,
  profile_id uuid UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  retry_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
REVOKE ALL ON public.study_binding, public.study_deletions FROM PUBLIC;
CREATE INDEX IF NOT EXISTS study_cleanup_due ON public.study_deletions(retry_at)
  WHERE profile_id IS NOT NULL;

-- Even a cleanup role cannot repoint pending work to another owner.
CREATE OR REPLACE FUNCTION public.study_clear_job() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.profile_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid job target'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.study_clear_job() FROM PUBLIC;
CREATE OR REPLACE TRIGGER study_clear BEFORE UPDATE OF profile_id ON public.study_deletions
  FOR EACH ROW EXECUTE FUNCTION public.study_clear_job();

-- Serialize first reads against deletion. A still-valid token must not
-- recreate a profile after the signed user.deleted event has committed.
CREATE OR REPLACE FUNCTION public.study_guard_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.clerk_id, 0));
  IF TG_OP='UPDATE' AND NEW.clerk_id IS DISTINCT FROM OLD.clerk_id THEN
    RAISE EXCEPTION 'Immutable identity';
  END IF;
  IF EXISTS (SELECT FROM public.study_deletions WHERE
    identity_digest=sha256(convert_to(NEW.clerk_id,'UTF8'))) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.study_guard_identity() FROM PUBLIC;
CREATE OR REPLACE TRIGGER study_guard BEFORE INSERT OR UPDATE OF clerk_id
  ON public.study_profiles FOR EACH ROW EXECUTE FUNCTION public.study_guard_identity();

CREATE OR REPLACE FUNCTION public.study_forget(owner_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE removed uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(owner_id, 0));
  DELETE FROM public.study_profiles WHERE clerk_id=owner_id RETURNING id INTO removed;
  INSERT INTO public.study_deletions(identity_digest,profile_id)
    VALUES (sha256(convert_to(owner_id,'UTF8')),removed)
    ON CONFLICT(identity_digest) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.study_forget(text) FROM PUBLIC;
-- Only new uploads get an intent. Never sweep an active account's bucket.
CREATE TABLE IF NOT EXISTS public.study_uploads (
  file_id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.study_profiles(id) ON DELETE CASCADE,
  retry_at timestamptz NOT NULL DEFAULT now()+interval '1 hour'
);
CREATE INDEX IF NOT EXISTS study_upload_due ON public.study_uploads(retry_at);
REVOKE ALL ON public.study_uploads FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.study_published() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  DELETE FROM public.study_uploads WHERE profile_id=NEW.profile_id AND file_id=NEW.id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.study_published() FROM PUBLIC;
CREATE OR REPLACE TRIGGER study_publish AFTER INSERT ON public.study_files
  FOR EACH ROW EXECUTE FUNCTION public.study_published();

CREATE OR REPLACE FUNCTION public.study_claim_upload() RETURNS TABLE(owner_uuid uuid, file_uuid uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  UPDATE public.study_uploads u SET retry_at=now()+interval '5 minutes'
  WHERE u.file_id=(SELECT x.file_id FROM public.study_uploads x WHERE x.retry_at<=now()
    AND NOT EXISTS (SELECT FROM public.study_files f WHERE f.id=x.file_id)
    ORDER BY x.retry_at LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING u.profile_id,u.file_id
$$;
REVOKE ALL ON FUNCTION public.study_claim_upload() FROM PUBLIC;
COMMIT;
