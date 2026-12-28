BEGIN;
ALTER TABLE public.study_binding ADD COLUMN IF NOT EXISTS worker_at timestamptz;
CREATE OR REPLACE FUNCTION public.study_worker_ready() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT FROM public.study_binding WHERE stage='preview'
    AND bucket='semigap-study-preview' AND worker_at>now()-interval '20 minutes')
    AND NOT EXISTS(SELECT FROM public.study_deletions WHERE profile_id IS NOT NULL AND requested_at<now()-interval '1 hour')
    AND NOT EXISTS(SELECT FROM public.study_uploads WHERE retry_at<now()-interval '1 hour')
$$;
REVOKE ALL ON FUNCTION public.study_worker_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.study_worker_ready() TO semigap_preview;
GRANT UPDATE(worker_at) ON public.study_binding TO semigap_jobs;
COMMIT;
