# ResumeAI development progress

Status: phased development in progress. This file tracks the supplied product brief and avoids presenting unfinished features as complete.

## Completed in this phase

- [x] Add resume upload byte, type, and text length bounds.
- [x] Label ATS output as a compatibility estimate, not an employer result or hiring prediction.
- [x] Prevent new one-time orders and subscriptions when the account already has active access.
- [x] Add duplicate verification handling to current one-time checkout paths.
- [x] Make the one-time access status route recognize both the purchase ledger and the entitlement written by the active checkout flow.
- [x] Add an account-scoped application tracker API backed by Supabase.
- [x] Add an additive SQL migration for tracker payload storage and validate it on the separate free staging project.
- [x] Add account-owned resume profile and AI conversation tables with RLS policies, validate them on staging, and add authenticated APIs plus opt-in local resume import.
- [x] Replace tracker browser-only writes with server persistence and provide explicit confirmation before importing legacy browser records.
- [x] Add tracker notes, interview date, follow-up reminder date, and offer detail fields using the account-scoped application payload.
- [x] Add job search employment, experience, salary-range and workplace filters, pagination, and a short-lived per-instance result cache.
- [x] Add AI-assisted extraction of natural-language search filters.
- [x] Add interview simulator, technical and behavioral preparation, practice quiz, answer feedback, certification, goals, progress, networking, and offer comparison actions.
- [x] Add DOCX document generation and browser print-to-PDF export for Career Studio responses.
- [x] Add a signed Razorpay subscription webhook route, server-only Supabase admin client, and validate the webhook event ledger migration on staging.
- [x] Add shared rate limits to resume analysis, AI assistant, matching, job search, and checkout/verification routes.
- [x] Remove unused cybersecurity-only analyzer fallback code; retain the active universal requirement extractor and truthful resume tailoring.
- [x] Add shared Supabase-backed job-search caching and atomic cross-instance rate limits; production fails closed if those migrations/service credentials are unavailable.
- [x] Add provider-page loading for public paged job sources and a bounded Remotive result batch. JSearch remains one provider page to avoid silently increasing paid API usage.
- [x] Connect Career Studio search intent to live provider search results and saving; load saved interview and offer details into relevant AI actions.
- [x] Add a company explorer built only from current provider listings and label its provider-supplied, unverified information clearly.
- [x] Add optional browser follow-up notifications while the tracker page is open.
- [x] Add mock-based payment signature, captured amount/currency/order, and subscription event-state tests.
- [x] Add exact migration order and Vercel configuration guidance plus a feature-by-feature status ledger.
- [x] Replace untyped Razorpay browser usage and remove explicit `any` lint errors across the current codebase.
- [x] Add a secret-free environment template, ignore local backup/archive files, and document local setup and deployment requirements.
- [x] Inspect the actual production schema and RLS policies using read-only queries; validate all migration steps (including payment-write policy hardening) on a separate free staging project with no production records.
- [x] Configure staging Supabase URL, publishable key, and server secret in the Vercel `resumeai-development` Preview scope only. No production settings changed.
- [x] Review the actual failed Vercel deployment log and identify Preview Supabase environment scope as the cause.

## Remaining product work

- [ ] Run a two-account row-isolation check in staging and verify the new Preview server key through a deployed Preview (requires explicit Preview deployment approval).
- [ ] Persist alerts, interview records, career goals, and progress history with user-controlled privacy and retention. Resumes and AI conversations now have migrations and APIs.
- [ ] Finish JSearch pagination only after confirming RapidAPI quota/overage behavior; improve global location accuracy and add saved search alerts.
- [ ] Add dynamic profession-specific question banks, automated reminders/notifications, full analytics, multiple calendar views, and persistent career progress history. The current interview and development actions use the shared AI assistant; tracker notes/dates/offers are persistent once migration is applied.
- [ ] Add multiple resume profiles and professional resume editing. Current exports provide valid DOCX and browser print-to-PDF for generated studio responses.
- [ ] Configure and validate subscription webhooks, renewal/expiry/cancellation/failure processing, event ordering/idempotency, and entitlement reconciliation using Razorpay test mode.
- [ ] Add bounded AI retries, comprehensive structured output validation across every AI path, and additional abuse protections. Rate limits and job cache are now shared through Supabase.
- [ ] Finish accessibility and responsive UX review; ensure each feature shown in navigation is functional.
- [ ] Add focused automated tests and run functional/security validation.
- [ ] Configure Preview AI (Anthropic), Razorpay test keys and webhook secret, and optional RapidAPI key through secure provider/Vercel settings. Production credentials remain separate.
- [ ] Run an approved Preview deployment to confirm the corrected Vercel build, staging database access, and non-production integrations.

## Current validation

- `npm run build`: passed.
- `npm run lint`: passed with no warnings or errors.
- The migrations have been applied to staging and RLS/grants/function privileges were checked. Cross-account access, real provider requests, browser exports, and Razorpay test lifecycle have not been exercised.
- `npm run test:security`: passed four mock-based payment and subscription security tests.
- No production migrations, payments, or deployments were run. The Preview deployment is not yet started.

## December 24 continuation

Implemented account-owned career workspace records, named resume profile selection and saving, and account-based matching. Removed automatic shared-browser resume loading from Studio; explicit import remains. Added migration 006 and two validation tests. No production changes, deployments or transactions. Current run: six unit tests passed (four inherited payment tests and two new record validation tests). Dependency installation failed in offline mode (uncached package); online attempt did not establish a usable dependency tree. Lint and build could not start because eslint and next were unavailable. Previous validation above is historical, not verification of this revision. See docs/continuation.md for release blockers.

## Offline workspace implementation

Added WorkspaceTools.tsx, workspace-tools.ts and four unit tests; integrated builder, scored practice, tracker insights and saved search execution into existing tabs. Existing account-owned profile/record APIs and migrations are reused; no new schema required for these changes. No new dependency, payment change, deployment or database operation. Node 22.16.0 ran all ten tests successfully; TypeScript transpile syntax checks on three changed source files returned zero diagnostics. Full type checking, ESLint, production build and browser/integration tests remain pending because project dependencies are unavailable. AI score is subjective practice feedback, not a validated hiring assessment. See FEATURE_STATUS.md for remaining gaps.

## Subsequent continuation
Added migration 007, history API, monthly activity panel, history aggregation test, and read-only account context for career assistant. No pricing/payment changes. 11/11 Node tests passed. Offline npm install failed ENOTCACHED; online install did not yield a usable dependency tree. ESLint and Next build could not start; global TypeScript check failed on missing dependency types. Node 22.16.0 is also below pdf2json's declared minimum 22.23.2. No staging credentials or browser runtime verification established; no database changes, deployment or payments performed. This is a partial release, not production-ready.

## Development branch integration, December 24
Compared continuation files to e27deee. Added calendar export, offer annualization, funnel, editable drafts, session averages, visible-tab alerts, optional ranking, listing disclosures and account summary opt-in. No new dependencies. Node 24.24.0, npm ci, 14 unit tests, TypeScript after Next type generation, lint and production build passed with temporary public Supabase configuration. Apply 006 then 007 once in isolated staging after confirming 001–005. Verify two accounts, payment sandbox, live providers, exports and notification permissions before release. No production changes.

## Staging integration follow-up
Applied 006 and 007 in one transaction on resumeai-staging. Confirmed RLS on both tables, enabled trigger, no authenticated history writes and zero non-SELECT payment policies. Transactional fixtures confirmed two events for save and status change, no event for a note edit, and zero visible records from the second identity. Verified rollback. Fixed required tracker columns and added saved offer terms, profile import, calendar grid, question practice, notifications and reviewed workspace saves. 20 tests, TypeScript, ESLint and Next production build passed with temporary public configuration. Local mocked Chromium tests at 390 and 1366 pixels exercised six tabs, document and calendar exports, record editing, assistant saves and compensation inputs. No live provider or payment testing.
