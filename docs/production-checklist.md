# Production configuration and migration checklist

Do not execute this checklist against production until the migration SQL and target schema have been reviewed and approved.

## Migration execution order

Run each file in the Supabase SQL editor or the team's approved migration workflow, in this exact order:

1. `supabase/migrations/202606120001_job_hunter_application_payload.sql` — requires the existing `public.job_hunter_applications` table and its `user_id` column. Adds JSON payload and update timestamp fields.
2. `supabase/migrations/202606120002_career_profiles_and_conversations.sql` — creates account-owned resume and conversation tables with owner-only RLS policies.
3. `supabase/migrations/202606120003_razorpay_webhook_processing.sql` — reuses an existing unique subscription ID constraint/index or creates one, adds entitlement expiry if missing, and creates the webhook event ledger.
4. `supabase/migrations/202606120004_vercel_shared_cache_and_limits.sql` — creates shared search cache and atomic API rate-limit storage/RPC. The RPC is executable only by `service_role`.
5. `supabase/migrations/202606120005_lock_payment_records.sql` — removes authenticated direct-write policies from purchases, entitlements and subscription records. Verified server routes and the signed webhook use the server-only service-role client for those writes.

For a clean non-production project, `supabase/staging/000_existing_application_schema.sql` reconstructs only the original base table definitions and RLS policies for migration testing. It contains no production data and is not a production migration.

### Read-only preflight checks

Confirm the expected relations, columns, RLS state and policies before running migrations:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('job_hunter_applications', 'job_hunter_subscriptions', 'user_entitlements', 'purchases');

select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('job_hunter_applications', 'job_hunter_subscriptions', 'user_entitlements', 'purchases')
order by table_name, ordinal_position;

select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('job_hunter_applications', 'user_entitlements', 'purchases');

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('job_hunter_applications', 'user_entitlements', 'purchases');

select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('job_hunter_subscriptions');

select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'user_entitlements'
  and column_name in ('user_id', 'product', 'status', 'expires_at', 'razorpay_payment_id', 'razorpay_subscription_id');

select razorpay_subscription_id, count(*)
from public.job_hunter_subscriptions
where razorpay_subscription_id is not null
group by razorpay_subscription_id
having count(*) > 1;
```

The last query must return no rows before migration 003. Confirm `user_id` is a UUID referencing `auth.users`, and confirm existing RLS policies restrict each account’s rows. The migrations are additive; they have not been executed by this project.

## Vercel environment configuration

Set these in Vercel project settings for the required deployment environment. Use values from the intended Supabase, Anthropic and Razorpay accounts; never put secret values in source control or `NEXT_PUBLIC_` variables.

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — browser-safe Supabase publishable key.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only; required for shared cache, rate-limit RPC, and Razorpay webhook processing.
- `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` — production AI; Vercel does not use local Ollama.
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` — use test credentials until test verification is complete.
- `RAZORPAY_WEBHOOK_SECRET` — must match the webhook secret configured for `/api/webhooks/razorpay` in the same Razorpay account.
- `RAPIDAPI_KEY` — optional; enables JSearch. Confirm quota and overage settings in RapidAPI before enabling.
- `AI_PROVIDER`, `OLLAMA_URL`, and `OLLAMA_MODEL` — local development settings; Ollama must not point to localhost in Vercel.

Also confirm project root is this repository, Node.js is 20 or newer, install uses this directory’s `package-lock.json`, and the production build command is `npm run build`.

## Verification sequence after approval

1. Apply migrations to a non-production Supabase project and verify row isolation with two test accounts.
2. Configure Razorpay test mode and webhook URL, then verify order signatures, ₹199 amount/currency/product/ownership, ₹599 subscription activation, duplicate events, cancellation, pause, halt and completion.
3. Verify the subscription plan ID in source matches the ₹599 monthly plan in the test account.
4. Confirm shared search cache and rate-limit RPC work across separate Vercel instances; the app fails closed for protected AI/search operations if shared rate limiting is unavailable.
5. Run `npm ci`, `npm run test:security`, `npm run lint`, and `npm run build` from the repository root.
6. Review the actual failed Vercel build log before changing project settings or deploying.

## Current account-access findings (2026-12-23)

- The failed Vercel deployment is a Preview build on branch `resumeai-development` at commit `a63bb11` (`Expand ResumeAI into universal AI career platform`). Vercel reports `npm run build` exited 1.
- Its Build Logs show compilation and TypeScript succeeded. Static prerendering of `/` failed at `app/page.tsx:20` because `@supabase/ssr` could not find the Supabase project URL and API key at module evaluation time.
- At review time, the Vercel project had `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured for **Production** only. The failed deployment uses **Preview**, so those values were absent from that build environment.
- The Supabase dashboard is authenticated. The Free organization had one existing account project with the production schema. A new `resumeai-staging` project was created under the same Free organization; no paid plan or service was selected.
- Read-only production metadata review confirmed `job_hunter_applications` exists with UUID `user_id`, owner-only CRUD RLS, and an existing `updated_at`. `job_hunter_subscriptions` exists with UUID `user_id`, owner-only SELECT plus direct owner INSERT/UPDATE policies, and a unique Razorpay subscription ID constraint. `user_entitlements` already has `expires_at`, but its owner INSERT/UPDATE policies allowed users to self-grant access. `purchases` also allowed owner INSERT. No duplicate Razorpay subscription IDs were found.
- Migration 003 was adjusted to avoid creating a redundant unique index when the base schema already has one. Migration 005 removes the payment-record write policies and the verification routes now use the server-only admin client for verified writes.
- The clean staging project was initialized with a schema-only fixture (no production rows) and the five migration steps were applied in dependency order through its SQL editor. A read-only postflight confirmed all nine application/cache tables have RLS enabled, owner-only policies remain for user data, payment/subscription direct-write policies are gone, and `consume_resumeai_rate_limit` is executable by `service_role` but not `authenticated` or `PUBLIC`.
- The unique subscription constraint was reused; no duplicate unique index was created. The staging database remains separate from the Production project. This was a SQL Editor validation run, not a migration-history deployment through the Supabase CLI.
- Vercel now has the staging Supabase URL, publishable key, and server-only staging secret configured for the `resumeai-development` Preview branch only. No Production values were changed. Vercel reports a new deployment is needed; it has not been started because deployment requires your approval.
- The project’s current Vercel variables include Razorpay key ID/secret scoped to Production. No Preview Razorpay test credentials, webhook secret, Anthropic API key, RapidAPI key, or Production service-role key were present in the environment-variable list. Do not copy Production Razorpay credentials into Preview.
- Local `npm run lint`, `npm run test:security`, `npm run build`, and `git diff --check` pass. These local results do not validate Vercel environment scopes, deployed integrations, live provider calls, or migration compatibility.

## Razorpay and Preview validation status (2026-12-23)

- The authenticated Razorpay dashboard currently opens in Live mode. Its visible Plans page is empty and its Webhooks settings list reports no configured webhook. These observations do not establish Test mode state. No live settings, plans, keys, or payments were changed.
- The application webhook endpoint is `/api/webhooks/razorpay`. Configure it only in Razorpay Test mode after the approved Preview deployment provides a stable Preview URL. Use a newly entered test-only webhook secret and the relevant subscription and payment events supported by the handler; place the same secret in the Preview-only Vercel scope. Never reuse the Production webhook secret.
- Existing local configuration references a ₹599 monthly subscription plan ID. Verify that ID against the existing Razorpay Test-mode plan before enabling checkout; do not create another plan. No payment was initiated.
- The new staging server key is present in Vercel Preview for branch `resumeai-development`; it has not had a successful API/runtime check yet. No deployment has been started, so the old exposed staging default key has not been revoked. After the user approves Preview deployment, verify the replacement with a harmless authenticated zero-row read against the staging project, confirm no service references the old key, then revoke only that old staging key and confirm it is inactive. Do not revoke any Production key.
- The Preview currently lacks test-only Razorpay credentials, a test webhook secret, Anthropic credentials, and a RapidAPI key. Enter these through Vercel’s secure environment editor only if needed and available; do not copy Production credentials to Preview. The AI provider integration cannot be validated on Vercel without its provider credential. Provider keys and account capabilities must be confirmed before calling the integration complete.
- Preview deployment approval is still required. The next deployment must target only branch `resumeai-development` and the `resumeai-development` Preview scope, then be checked for successful build, staging Supabase connectivity, and smoke tests. Do not promote it or deploy Production as part of this validation.
