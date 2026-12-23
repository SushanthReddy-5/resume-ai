# Payment policy security remediation

## Finding and impact

The production schema currently allows authenticated users to insert purchase and entitlement rows and to insert or update their own Job Hunter subscription rows. Row ownership checks do not make these writes trustworthy: a user can create or alter records used to decide whether paid features are enabled. This creates a self-grant / subscription-state forgery risk. Existing owner-only reads remain appropriate.

## Exact change

Migration `supabase/migrations/202606120005_lock_payment_records.sql` drops these five policies:

```sql
DROP POLICY IF EXISTS "Users can insert their own purchases" ON public.purchases;
DROP POLICY IF EXISTS "Users can insert own entitlements" ON public.user_entitlements;
DROP POLICY IF EXISTS "Users can update own entitlements" ON public.user_entitlements;
DROP POLICY IF EXISTS "Users can create their own Job Hunter subscription" ON public.job_hunter_subscriptions;
DROP POLICY IF EXISTS "Users can update their own Job Hunter subscription" ON public.job_hunter_subscriptions;
```

It retains owner SELECT policies. Trusted writes are performed by server routes after authentication and provider verification using the server-only Supabase service-role client. Payment verification must validate the expected order or subscription, signature, amount/currency, user ownership, and provider status before writing. The Razorpay webhook must validate its signature before processing events. Do not grant service-role credentials to the browser.

## Production rollout

1. Confirm a protected Production `SUPABASE_SERVICE_ROLE_KEY` is securely configured in Vercel and available only to server runtime. Do not copy it into Preview or source control.
2. Confirm the target schema and policy names using the read-only preflight in `docs/production-checklist.md`; take a schema-only backup/export through the approved Supabase workflow.
3. Schedule a short checkout/subscription maintenance window. Deploy the reviewed server code that uses verified service-role writes, then apply migration 005 immediately. If deployment and SQL cannot be coordinated, pause payment entry points until both are ready. Do not apply this migration while the deployed code still depends on client-side writes.
4. Run the checks below and a controlled test-mode verification. Do not use a live payment.

Postflight policy check:

```sql
SELECT tablename, policyname, roles, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('purchases', 'user_entitlements', 'job_hunter_subscriptions')
ORDER BY tablename, policyname;
```

Verify no authenticated INSERT/UPDATE policy remains on those three tables; owner SELECT policies remain. Then verify an authenticated client cannot write these rows, while the verified server flow can create/update them. Confirm a forged/unverified payment and a mismatched owner are rejected and do not alter entitlements.

## Rollback and recovery

This migration is intentionally fail-closed. Do **not** restore the five owner-write policies in Production as a rollback; doing so reopens the vulnerability. If payment writes fail after rollout, pause checkout/subscription actions, inspect server logs without logging credentials or payment secrets, repair the service-role configuration or route, then roll forward with a compatible code fix. Keep the restrictive policies in place. If an application rollback is necessary, roll back only to a version that still performs all trusted payment writes server-side with the service-role client.

For a non-production environment only, the previous policies can be recreated from the staging baseline at `supabase/staging/000_existing_application_schema.sql` to reproduce the prior behavior. That is not an approved Production rollback. Production recovery requires a separately reviewed migration and explicit approval.

## User-visible impact

After the policy change, direct browser writes to payment, entitlement, or subscription tables are denied. Verified payment and subscription flows continue through server routes. During an uncoordinated rollout, checkout verification or webhook processing may fail until the server-only service-role setting and compatible code are available; users could see delayed activation. Webhook retries and idempotent handling should recover events after service is restored. No existing rows are deleted or rewritten by migration 005.
