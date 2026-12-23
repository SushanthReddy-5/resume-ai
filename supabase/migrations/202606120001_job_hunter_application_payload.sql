-- Additive application tracker support. Review against the target schema
-- before applying; this file is intentionally not executed by the app.
ALTER TABLE IF EXISTS public.job_hunter_applications
  ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE IF EXISTS public.job_hunter_applications
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS job_hunter_applications_user_updated_idx
  ON public.job_hunter_applications (user_id, updated_at DESC);
