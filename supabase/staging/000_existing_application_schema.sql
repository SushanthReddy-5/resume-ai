-- STAGING ONLY: reconstruct the pre-migration ResumeAI base schema from a
-- read-only production metadata review. No production records are copied.
-- This is a clean test fixture, not an additional production migration.
CREATE TABLE public.job_hunter_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id text NOT NULL,
  title text NOT NULL,
  company text,
  location text,
  description text,
  job_url text,
  source text,
  job_type text,
  salary text,
  remote boolean DEFAULT false,
  match_score integer CHECK (match_score >= 0 AND match_score <= 100),
  match_reason text,
  matched_skills jsonb DEFAULT '[]'::jsonb,
  missing_skills jsonb DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'Saved' CHECK (status = ANY (ARRAY['Saved','Applied','Interview','Rejected','Offer']::text[])),
  notes text DEFAULT '',
  interview_at timestamptz,
  follow_up_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (user_id, job_id)
);

CREATE TABLE public.job_hunter_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  razorpay_subscription_id text NOT NULL UNIQUE,
  razorpay_plan_id text NOT NULL,
  status text NOT NULL DEFAULT 'created',
  paid_count integer DEFAULT 0,
  total_count integer DEFAULT 1200,
  current_start bigint,
  current_end bigint,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  razorpay_order_id text NOT NULL UNIQUE,
  razorpay_payment_id text NOT NULL UNIQUE,
  amount integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'verified',
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.user_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  razorpay_payment_id text,
  razorpay_subscription_id text,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, product)
);

CREATE INDEX job_hunter_applications_user_idx ON public.job_hunter_applications (user_id);

ALTER TABLE public.job_hunter_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can create own applications" ON public.job_hunter_applications FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own applications" ON public.job_hunter_applications FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can read own applications" ON public.job_hunter_applications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own applications" ON public.job_hunter_applications FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.job_hunter_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can create their own Job Hunter subscription" ON public.job_hunter_subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own Job Hunter subscription" ON public.job_hunter_subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view their own Job Hunter subscription" ON public.job_hunter_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);

ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can insert their own purchases" ON public.purchases FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view their own purchases" ON public.purchases FOR SELECT TO authenticated USING (auth.uid() = user_id);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can insert own entitlements" ON public.user_entitlements FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own entitlements" ON public.user_entitlements FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view their own entitlements" ON public.user_entitlements FOR SELECT TO authenticated USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_hunter_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.job_hunter_subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.purchases TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_entitlements TO authenticated;
