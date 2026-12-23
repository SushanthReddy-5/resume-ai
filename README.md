# ResumeAI

ResumeAI is a Next.js career platform with resume analysis, account sign-in, job discovery, AI career tools, application tracking, and Razorpay purchase flows.

## Local setup

1. Install Node.js 20 or newer and run `npm ci`.
2. Copy `.env.example` to `.env.local` and set the required local values. Never commit `.env.local`.
3. Configure a Supabase project and its authentication redirect URLs.
4. For local AI, run Ollama and pull the model named by `OLLAMA_MODEL`. Alternatively configure Anthropic and set `AI_PROVIDER=anthropic`.
5. Run `npm run dev`; use `npm run build` for a production build.

## Configuration

See [.env.example](.env.example) for the variable names. On Vercel, configure the Supabase URL and publishable key, `ANTHROPIC_API_KEY`, and `ANTHROPIC_MODEL` in the project’s environment settings. The production AI path uses Anthropic and does not call local Ollama. `RAPIDAPI_KEY` is optional; without it, JSearch is unavailable while other configured public providers may still return results.

Razorpay uses `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` on the server. Configure test credentials for non-production validation. The current subscription create route refers to a Razorpay plan ID in source; confirm that this plan exists in the intended Razorpay account and matches ₹599 monthly before enabling checkout. Never expose a secret using a `NEXT_PUBLIC_` variable. The webhook route also requires the server-only Supabase service role key and the webhook URL `/api/webhooks/razorpay` configured in Razorpay.

## Data and migrations

Supabase handles authentication and user entitlements. Job Hunter application records, resume profiles, and AI conversations require the additive migrations in `supabase/migrations/`. Review them against the target schema and RLS policies before applying them. The application does not run migrations automatically. Existing `jobhunter_tracker` browser data stays local until the signed-in user chooses **Import browser data** in the tracker; browser resume text has a separate explicit import action in Career Studio.

The Career Studio can persist a primary resume profile and per-action conversation histories after the career-data migration. The application tracker stores notes, interview dates, reminders, and offer details after its migration. Browser reminders are displayed in the tracker but do not send push or email notifications.

## Payments

Pricing is ₹199 for Single Application and ₹599 monthly for Job Hunter. Checkout creation and verification are server routes and validate Razorpay payment details. Validate only with Razorpay test credentials and test accounts. Production charges, payment-record changes and live entitlement corrections require explicit authorization. A signed Razorpay subscription webhook handler is available; it requires the webhook migration, unique subscription ID data, Razorpay webhook configuration, and server-only service role credentials.

## Deploying on Vercel

Import this repository with the project root set to the directory containing this `package.json`. Use the lockfile in that directory and run `npm run build`. Set Node.js 20 or newer and configure the production variables above. Verify Supabase redirect URLs, Razorpay test/live mode, plan configuration, and provider quotas. Do not deploy live payments until the Razorpay configuration and webhook lifecycle have been reviewed.

The local build has succeeded, with a warning that a parent-directory `package-lock.json` was ignored because it is outside this Git repository. It did not prevent the local build. Compare the Vercel project root and actual deployment build log before deciding whether this warning is related to a deployment failure.

## Current feature status

- Working foundation: authentication, resume PDF/DOCX text extraction, AI-based universal requirement extraction, job providers, job matching, Career Studio actions, Razorpay checkout and entitlement checks.
- Improved in the current development phases: upload bounds and type checks, ATS estimate wording, duplicate checkout prevention, payment verification idempotency checks, subscription expiry handling, account-scoped application tracker and explicit legacy imports, tracker notes/interview/reminder/offer fields, provider-paged search with a shared short-lived Supabase cache, cross-instance rate limits, connected AI job search/offer/interview context, browser reminders, and DOCX plus print-to-PDF exports.
- Still required for the full product brief: inspect and apply reviewed migrations; source-backed salary data; verified company sources; saved search alerts; deeper question banks and simulator scoring; a calendar view; background reminder delivery; multiple resume profiles; and end-to-end account isolation/accessibility review. See [FEATURE_STATUS.md](FEATURE_STATUS.md) for all 37 feature states and [docs/production-checklist.md](docs/production-checklist.md) for migration and Vercel configuration order.

Shared job-search caching and atomic rate limits use Supabase tables/RPC from migration 004. They are cross-instance when the migration and `SUPABASE_SERVICE_ROLE_KEY` are configured. In Vercel, protected AI/search endpoints fail closed when the shared limiter is unavailable; local development uses a process-local fallback. Browser follow-up notifications only run while the signed-in tracker page is open.

## Validation

Run `npm run build` for production compilation and type validation. Run `npm run lint` for ESLint. No production database changes, payments or deployments are part of local development validation.
