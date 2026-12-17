# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-010 DONE); next T-011
- Latest commit: pending T-010 commit
- Verification: T-010 `typecheck`, `lint`, `npx vitest run tests/attendance.test.ts` — 3/3 passing.

## Completed work
- T-001..T-010 done. T-010 adds:
  - Shifts `/api/v1/shifts` (feature `attendance`, `SHIFT_READ`/`SHIFT_MANAGE`): paginated/search/filter list, detail, create/update/delete; `HH:mm` validation; unique name (`SHIFT_NAME_TAKEN`); delete blocked while employees assigned (`SHIFT_IN_USE`); sorted unique `workingDays` (0-6).
  - Holidays `/api/v1/holidays` (feature `attendance`, `HOLIDAY_READ`/`HOLIDAY_MANAGE`): list with year/from/to/search/sort/pagination, detail, CRUD; duplicate org+name+date rejected (`HOLIDAY_EXISTS`).
  - Attendance `/api/v1/attendance` (feature `attendance`):
    - `POST /check-in`, `POST /check-out` (`ATTENDANCE_SELF`): self employee profile required; org timezone used for local date/time (`OrganizationSetting.timezone`); duplicate check-in/out rejected; late minutes = local check-in minus shift start minus grace on shift working days; worked minutes = elapsed minus shift break; status `LATE` when late else `PRESENT`.
    - `GET /me` (`ATTENDANCE_SELF`) own records; `GET /`, `GET /:id`, `GET /summary` (`ATTENDANCE_READ`) with employee scope (`src/lib/scope.ts` — dept manager sees self + reports + same dept); list filters date/from/to/employee/department/status.
    - `POST /mark` upsert by org+employee+date (`ATTENDANCE_MANAGE`): manual status, check-in/out times, shift override, notes; non-working statuses (`ABSENT`, `ON_LEAVE`, `HOLIDAY`) clear times; invalid ranges rejected (`ATTENDANCE_INVALID_TIME_RANGE`).
    - `PATCH /:id`, `DELETE /:id` (`ATTENDANCE_MANAGE`) recompute minutes/status and audit.
    - Summary returns totals + per-employee buckets (present/absent/late/halfDay/onLeave/holiday, workedMinutes, lateMinutes) within max 366-day range, respecting scope.
  - `src/lib/date.ts`: `getZonedDateParts`, `parseTimeToMinutes`, `dayOfWeekForDateOnly`, `eachDateInRange`, `addUtcMonths`; `timeOfDaySchema`, `isoTimestampSchema` in validation.
  - New localized codes for shifts/holidays/attendance.

## Next task
- T-011: Leave: types, balances, requests with working-day calc, approve/reject/cancel, balance transactions, multi-step workflow config (feature gated) (`src/modules/leave/*`, `src/modules/workflows/*`).

## Key decisions
- Attendance dates are stored as UTC midnight date-only values derived from the organization's configured timezone; check-in/out timestamps remain UTC instants.
- Late/worked calculations use shift start time, grace minutes, break minutes in organization local time; manual marks can override shift per record.
- Everything attendance-related is gated by the `attendance` feature (Free plan includes it); `ATTENDANCE_SELF`, `ATTENDANCE_READ`, `ATTENDANCE_MANAGE` separate self vs management operations.
