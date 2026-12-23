-- Idempotency support for authenticated Razorpay subscription webhooks.
-- Review duplicate subscription IDs before applying this unique index.
DO $$ BEGIN
  IF to_regclass('public.job_hunter_subscriptions') IS NULL THEN
    RAISE EXCEPTION 'public.job_hunter_subscriptions must exist before migration 003';
  END IF;
  -- Reuse an existing unique constraint/index when the base schema already
  -- guarantees one subscription per Razorpay ID.
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'job_hunter_subscriptions'
      AND indexdef ILIKE '%CREATE UNIQUE INDEX%'
      AND indexdef ILIKE '%(razorpay_subscription_id)%'
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX job_hunter_subscriptions_razorpay_id_uidx ON public.job_hunter_subscriptions (razorpay_subscription_id)';
  END IF;
END $$;

ALTER TABLE IF EXISTS public.user_entitlements
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE TABLE IF NOT EXISTS public.razorpay_webhook_events (
  event_id text PRIMARY KEY,
  event text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;
