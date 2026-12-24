# Continuation handoff

Base archive commit e27deee7a8e784f7aa1c68500a3c215dc22c4838. Existing payment code and pricing unchanged. No new paid provider or environment variable.

Changed: app/job-hunter/page.tsx, app/job-hunter/components/CareerStudio.tsx, app/api/job-hunter/context/route.ts, FEATURE_STATUS.md, DEVELOPMENT_PROGRESS.md. Added: CareerRecords.tsx, app/api/job-hunter/records/route.ts, lib/career-records.ts, migration 006, tests/career-records.test.ts, this handoff.

Local: use Node >=22.23.2 (pdf2json engine requirement), npm ci, copy .env.example to .env.local and configure non-production credentials. Set AI_PROVIDER=ollama for local Ollama or configure Anthropic. Run npm run test:security, npm run lint, npx tsc --noEmit, npm run build, npm run dev. Do not commit credentials.

Staging: follow docs/production-checklist.md and payment-policy-remediation.md. Apply baseline only on a fresh non-production database, then migrations 001–005 in order if not already applied, then 006 once. Migration 006 creates career_records with owner RLS. Use isolated Preview environment and Razorpay test credentials only. No migration was executed in this run.

Release gates: dependency install, lint/type/build, two-account RLS and entitlement checks, profile save/load, record CRUD, browser accessibility, live job-provider coverage, AI response validation, Razorpay test-mode lifecycle and duplicate-charge checks. Existing payment policy remediation remains mandatory. Do not release until reviewed and approved. No automatic job alerts, independent salary/certification sources, structured interview grading, full analytics or resume builder delivered in this phase. Record UI is manual, not an automated assistant. Existing browser legacy data requires explicit import. Named profiles use existing schema; Primary is used for job matching. No claim of production readiness.
