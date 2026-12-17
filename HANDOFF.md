# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-013 DONE); next T-014
- Latest commit: pending T-013 commit
- Verification: T-013 `typecheck`, `lint`, `npx vitest run tests/recruitment.test.ts` — 3/3 passing.

## Completed work
- T-001..T-013 done. T-013 adds:
  - Recruitment `/api/v1/recruitment/*` gated by `requireFeature("recruitment")` (Free/Starter denied with `FEATURE_NOT_AVAILABLE`).
  - Job openings (`/jobs`, `RECRUITMENT_READ`/`RECRUITMENT_MANAGE`): paginated list with search/status/employment type/department/designation filters; detail; create/update/delete; validates department and designation belong to org; salary range validation; `CLOSED` jobs cannot receive applicants; delete blocked while applicants exist (`JOB_OPENING_IN_USE`); audit logs.
  - Applicants (`/applicants`): create (unique email per job, `APPLICANT_EMAIL_TAKEN`; job must exist and not be CLOSED), list with job/stage/source/search filters and sorting, detail, update (duplicate email check), stage change, delete (blocked when documents attached `APPLICANT_HAS_DOCUMENTS`).
  - Stage transitions enforced strictly: `APPLIED→SCREENING|REJECTED`, `SCREENING→INTERVIEW|REJECTED`, `INTERVIEW→OFFER|REJECTED`, `OFFER→HIRED|REJECTED`; `HIRED`/`REJECTED` terminal; invalid/same transitions 409 `APPLICANT_INVALID_STAGE_TRANSITION`; stage notes appended; `hiredAt` set on HIRED.
  - Funnel `GET /jobs/:id/funnel` (`RECRUITMENT_READ`): stage counts, total applicants, hiredCount, openVacancies (clamped ≥0).
  - Localized recruitment error codes in en/bn/hi.

## Next task
- T-014: Performance: reviews, goals/progress, feedback; manager/self scopes; `performance` feature gate (`src/modules/performance/*`). Review lifecycle; employee updates own goal progress only; dept manager scope; feature gate; tests.

## Key decisions
- Job openings are not soft-deleted; deletion is blocked while applicants exist to preserve recruitment history.
- Applicant stage progression is strictly linear with rejection allowed from any non-terminal stage; terminal states cannot change.
- Funnel metrics derive from applicant stage groupBy scoped by organization and job opening.
- Route ordering: `/jobs/:id/funnel` registered before `/jobs/:id`; `/applicants/:id/stage` before generic routes as needed.
