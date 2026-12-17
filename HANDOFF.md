# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-009 DONE); next T-010
- Latest commit: pending T-009 commit
- Verification: T-009 `typecheck`, `lint`, `npx vitest run tests/employees.test.ts` — 3/3 passing.

## Completed work
- T-001..T-009 done. T-009 adds:
  - `src/lib/date.ts` (UTC date-only parsing/formatting/helpers) and `dateOnlySchema` + `optionalNullableTextSchema` in `src/lib/validation.ts`.
  - `src/lib/scope.ts`: `getEmployeeScope` / `buildEmployeeScopeWhere` — COMPANY_ADMIN & HR_MANAGER ORG scope, DEPARTMENT_MANAGER scoped to self + direct reports + same department, EMPLOYEE self only.
  - Departments module (`/api/v1/departments`): paginated/search/sort list, detail, create, update, delete; unique name per org; manager must be org employee; delete blocked while active employees assigned (`DEPARTMENT_IN_USE`); gated by `core_hr`; reads `DEPARTMENT_READ`, writes `DEPARTMENT_MANAGE`.
  - Designations module (`/api/v1/designations`): same CRUD patterns; unique title; delete blocked while assigned (`DESIGNATION_IN_USE`).
  - Employees module (`/api/v1/employees`): `GET /me`, scoped list (`search`, department/designation/manager/status/type filters, sort, pagination), scoped detail, create/update/soft-delete; auto `HIRED` history on create and automatic change history (`DEPARTMENT_CHANGE`, `DESIGNATION_CHANGE`, `MANAGER_CHANGE`, `STATUS_CHANGE`, `TERMINATED`, `REHIRED`, etc.) on update with optional `effectiveDate`; manual history `GET/POST /:id/history`; manager cycle/self validation; user link uniqueness; department/designation/shift existence checks; active employee plan limit enforced on create and re-activation via `assertEmployeeLimit`; soft delete sets `deletedAt` and clears department manager references. Soft-deleted employees excluded from lists, detail, scope and limit counts.
  - New localized codes: `DEPARTMENT_*`, `DESIGNATION_*`, `EMPLOYEE_*`, `SHIFT_NOT_FOUND`.

## Next task
- T-010: Shifts, holidays, attendance: check-in/out, manual mark, list/filter, summaries, self scope (`src/modules/attendance/*`, `shifts/*`, `holidays/*`).

## Key decisions
- Employee records are soft-deleted (`deletedAt`), all reads filter `deletedAt: null`; active count excludes `TERMINATED` and `INACTIVE`.
- History snapshots store JSON old/new values; create uses `HIRED`; update derives change events only for fields actually changed.
- Attendance/self endpoints should reuse `src/lib/scope.ts` and `src/lib/date.ts`.
- Vitest `testTimeout`/`hookTimeout` raised to 120s because the remote Neon database adds latency per query.
