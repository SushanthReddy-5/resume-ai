-- Shared job-search cache and atomic rate-limit buckets for Vercel instances.
CREATE TABLE IF NOT EXISTS public.job_search_cache (
  cache_key text PRIMARY KEY,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.job_search_cache ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS job_search_cache_expiry_idx ON public.job_search_cache (expires_at);
-- RLS intentionally has no user policies for this server-only cache. The
-- service role still needs SQL privileges in addition to its RLS bypass.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_search_cache TO service_role;

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key text PRIMARY KEY,
  request_count integer NOT NULL,
  reset_at timestamptz NOT NULL
);
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_resumeai_rate_limit(
  p_key text,
  p_limit integer,
  p_window_ms integer
) RETURNS TABLE (allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_reset_at timestamptz;
BEGIN
  INSERT INTO public.api_rate_limits (bucket_key, request_count, reset_at)
  VALUES (p_key, 1, now() + (greatest(p_window_ms, 1000) * interval '1 millisecond'))
  ON CONFLICT (bucket_key) DO UPDATE SET
    request_count = CASE WHEN api_rate_limits.reset_at <= now() THEN 1 ELSE api_rate_limits.request_count + 1 END,
    reset_at = CASE WHEN api_rate_limits.reset_at <= now() THEN now() + (greatest(p_window_ms, 1000) * interval '1 millisecond') ELSE api_rate_limits.reset_at END
  RETURNING request_count, reset_at INTO v_count, v_reset_at;

  RETURN QUERY SELECT v_count <= greatest(p_limit, 1), greatest(1, ceil(extract(epoch FROM (v_reset_at - now())))::integer);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_resumeai_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_resumeai_rate_limit(text, integer, integer) TO service_role;
