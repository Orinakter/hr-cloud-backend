# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-012 DONE); next T-013
- Latest commit: pending T-012 commit
- Verification: T-012 `typecheck`, `lint`, `npx vitest run tests/payroll.test.ts` — 4/4 passing.

## Completed work
- T-001..T-012 done. T-012 adds:
  - Payroll `/api/v1/payroll/*` gated by `requireFeature("payroll")` (Free/Starter denied with `FEATURE_NOT_AVAILABLE`).
  - Salary components (`/components`, `PAYROLL_READ`/`PAYROLL_MANAGE`): paginated list/search/type/active filters, detail, CRUD; `FIXED` or `PERCENTAGE` calculation validated (fixed > 0, percentage 1–100 for percentage, fixed-only for fixed); unique name per org (`SALARY_COMPONENT_NAME_TAKEN`); audit logs.
  - Employee salaries (`/salaries`): `PUT /salaries/:employeeId` upserts base salary cents, currency (3-letter ISO upper), effective date, active flag, employee existence validation, audit; `GET /salaries` filters search/department/isActive; `GET /salaries/:employeeId`; `GET /salaries/me` (`PAYROLL_SELF`).
  - Payroll runs (`/runs`):
    - `POST /` creates a period (month/year) run; duplicate org+period blocked (`PAYROLL_PERIOD_EXISTS`); eligible = non-deleted employees not `TERMINATED`/`INACTIVE` with active salary effective on/before period end; rejects none (`PAYROLL_NO_ELIGIBLE_EMPLOYEES`).
    - Computes payslips from active salary components: gross = basic + fixed/percentage earnings; deductions = fixed/percentage deductions; net = gross − deductions; percentage rounded to nearest cent; breakdown JSON stores basic, earnings, deductions, totals. Run totals and employeeCount stored.
    - `POST /:id/process` DRAFT→PROCESSED (payslips ISSUED + issuedAt, processedBy/processedAt); `POST /:id/pay` PROCESSED→PAID (payslips PAID + paidAt); `POST /:id/cancel` DRAFT/PROCESSED→CANCELLED (payslips reset to DRAFT); invalid transitions 409 `PAYROLL_RUN_INVALID_STATE`; audit logs.
    - List/filter year/month/status/sort/pagination; detail includes payslips.
  - Payslips (`/payslips`): `GET /me` (`PAYROLL_SELF`) only own ISSUED/PAID slips from non-cancelled runs; `GET /` (`PAYROLL_READ`) filters employee/run/year/month/status; `GET /:id` (`PAYROLL_SELF`) enforces ownership unless `PAYROLL_READ` (foreign users get 404 `PAYSLIP_NOT_FOUND`).
  - Summary `GET /payroll/summary?year=` (`PAYROLL_READ`): totals (gross/deductions/net/employeeCount/runs excluding CANCELLED) + counts by status.
  - Localized payroll error codes in en/bn/hi.

## Next task
- T-013: Recruitment: job openings CRUD, applicants, stages, funnel metrics; `recruitment` feature gate (`src/modules/recruitment/*`). CRUD/stage transitions validated; funnel counts correct; feature gate; tests.

## Key decisions
- Salary component definitions are organization-wide and applied to every eligible employee in a run; EmployeeSalary holds base salary per employee.
- Runs snapshot computed payslip values and breakdown JSON at creation; later salary/component edits do not retroactively change draft/processed runs.
- Employee-visible payslips are limited to ISSUED/PAID of non-cancelled runs; draft runs and cancelled runs stay hidden until processed.
- Route-level query validation (`validate({ query })`) assigns parsed query to `req.query`; controllers cast the already-parsed query rather than re-parsing transformed booleans.
