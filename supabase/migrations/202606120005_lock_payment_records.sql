-- Payment and subscription records are written only by verified server-side flows.
-- Account users keep SELECT access through the existing owner policies.
DROP POLICY IF EXISTS "Users can insert their own purchases" ON public.purchases;
DROP POLICY IF EXISTS "Users can insert own entitlements" ON public.user_entitlements;
DROP POLICY IF EXISTS "Users can update own entitlements" ON public.user_entitlements;
DROP POLICY IF EXISTS "Users can create their own Job Hunter subscription" ON public.job_hunter_subscriptions;
DROP POLICY IF EXISTS "Users can update their own Job Hunter subscription" ON public.job_hunter_subscriptions;
