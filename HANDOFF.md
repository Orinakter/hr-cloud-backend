# HANDOFF.md

## Current status
- Phase: Phase 3 — Engagement & Insight (T-017 DONE); next T-018
- Latest commit: `f3e9477` (T-017)
- Verification: T-017 `npm run typecheck`, `npm run lint`, `npm run build`, `npx vitest run tests/analytics-reports.test.ts` — 4/4 passing.

## Completed work
- T-001..T-017 done. T-017 adds:
  - Shared reporting helpers in `src/lib/reporting.ts` (org timezone, inclusive UTC date ranges defaulting to month-to-date, 366-day max, month buckets, percentage helpers) and date-range validation helpers in `src/lib/validation.ts`.
  - Analytics module `/api/v1/analytics/*` (`requireAuth`, `requireOrganization`, feature gated, tenant scoped):
    - `GET /analytics/dashboard` (`basic_reports` + `ANALYTICS_VIEW`): headcount snapshot (total/active-on-date/by-status/new hires/exits this month), today's attendance metrics (rates from scheduled records), pending leave requests, plus optional `payrollCurrentMonth`, `performance`, `openJobOpenings`/`totalApplicants` sections gated by both plan feature and role permission. Employee-scoped for department managers.
    - Advanced endpoints (`advanced_analytics` + `ANALYTICS_ADVANCED`, plus module feature): `GET /analytics/advanced/headcount-growth`, `/attendance`, `/leave`, `/payroll`, `/recruitment`, `/performance`; all accept optional `from`/`to` (`YYYY-MM-DD`). Attendance/leave accept `departmentId`; leave accepts `year`.
    - Stats: monthly growth series/opening/closing hires-exits; attendance totals/byDepartment/byDay with `attendanceRate`, `absenceRate`, `punctualityRate`; leave request counts plus per-type allocation utilization and approved days by department; payroll monthly cost series and non-cancelled totals; recruitment stages/by-opening funnel/hire rate/average time-to-hire; performance review/goal/feedback aggregates.
  - Reports module `/api/v1/reports/*` (`basic_reports` + `REPORTS_VIEW`): `GET /reports/headcount` (as-of snapshot grouped by status/type/department/designation), `GET /reports/attendance`, `GET /reports/leave` (attendance/leave reuse the analytics services).
  - Added localized `REPORTING_INVALID_DATE_RANGE` (en/bn/hi).
  - Tests in `tests/analytics-reports.test.ts` cover Starter basic/dashboard access vs advanced denial, Business advanced aggregates, entitlement gating of optional dashboard sections, role/department scope, tenant isolation, permission/401/403, validation and max-range errors.
- Changed files: `src/lib/reporting.ts`, `src/lib/validation.ts`, `src/lib/i18n.ts`, `src/routes/index.ts`, `src/modules/analytics/*`, `src/modules/reports/*`, `tests/analytics-reports.test.ts`, `ROADMAP.md`, `HANDOFF.md`.
- Note: `api.json` does not exist yet; T-018 owns the full OpenAPI contract. T-017 endpoints must be included there.

## Next task
- T-018: OpenAPI 3.1 contract `api.json` for every implemented endpoint (schemas, examples, errors, auth, pagination, uploads, webhooks); add `scripts/build-openapi.ts`, `scripts/validate-openapi.ts` and package scripts `openapi:build`/`openapi:validate`; `api.json` valid JSON + OpenAPI 3.1 validation passes; every route in code documented; no unimplemented endpoints listed.

## Key decisions
- Analytics/report date ranges use UTC date-only values inclusive; defaults are first of current month through today in the organization timezone; max 366 days.
- Employee active on date means `dateOfJoining <= date` and (`dateOfLeaving` null or `dateOfLeaving > date`), excluding soft-deleted employees.
- Attendance rates: attendance = (present + late + halfDay) / (records - onLeave - holiday); absence = absent / same; punctuality = (present + halfDay) / (present + late + halfDay).
- Advanced analytics endpoints are gated by `advanced_analytics` plus the relevant module feature; `ANALYTICS_ADVANCED` is currently only held by COMPANY_ADMIN.
- Reports/analytics scope employee data by `buildEmployeeScopeWhere`; optional dashboard sections require both plan feature and role permission.
