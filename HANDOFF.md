# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-011 DONE); next T-012
- Latest commit: pending T-011 commit
- Verification: T-011 `typecheck`, `lint`, `npx vitest run tests/leave.test.ts` — 4/4 passing.

## Completed work
- T-001..T-011 done. T-011 adds:
  - Leave types `/api/v1/leave/types` (`leave` feature, `LEAVE_TYPE_READ`/`LEAVE_TYPE_MANAGE`): paginated list/search/active filter, detail, CRUD; unique code/name per org (`LEAVE_TYPE_CODE_TAKEN`, `LEAVE_TYPE_NAME_TAKEN`); delete blocked while requests reference (`LEAVE_TYPE_IN_USE`).
  - Balances `/api/v1/leave/balances`:
    - `POST /initialize` (`LEAVE_BALANCE_MANAGE`) idempotently creates balances for all active employees and leave types from each type's `defaultAnnualDays` (`skipDuplicates`).
    - `GET /` (`LEAVE_READ`) filters year/employee/leaveType; `GET /me` (`LEAVE_SELF`) own balances.
    - `POST /` (`LEAVE_BALANCE_MANAGE`) upserts allocated days; rejects allocation below used days (`LEAVE_BALANCE_BELOW_USED`).
  - Leave requests `/api/v1/leave/requests`:
    - `POST /` (`LEAVE_APPLY`): validates non-crossing same-year range, counts working days from `OrganizationSetting.workingDays` (default Mon–Fri) excluding org holidays; rejects empty working-day range (`LEAVE_NO_WORKING_DAYS`), overlapping pending/approved requests (`LEAVE_OVERLAP`), missing/insufficient balance where required.
    - Selects first active `LEAVE` approval workflow when org has `workflows` feature; otherwise single-step manager/admin/HR approval. Leave types with `requiresApproval=false` auto-approve and deduct balance immediately.
    - `GET /` (`LEAVE_READ`) scoped list via `buildEmployeeScopeWhere` with status/type/employee/date filters; `GET /me` (`LEAVE_SELF`); `GET /:id` scoped detail.
    - `POST /:id/approve` and `/reject` (`LEAVE_APPROVE`): multi-step workflow enforces current step role (`LEAVE_STEP_NOT_AUTHORIZED`), department manager must manage applicant; final approval locks balance row `FOR UPDATE` and deducts atomically; notifications emitted to employee/approvers.
    - `POST /:id/cancel` (`LEAVE_APPLY`): owner or `LEAVE_MANAGE`; only pending/approved; releases deducted balance on approved cancellation (`LEAVE_REQUEST_NOT_CANCELABLE`).
    - Pending/approved status guard for reviews (`LEAVE_REQUEST_NOT_PENDING`); audit logs for requests/types/balances/workflows.
  - Workflows `/api/v1/workflows` (`workflows` feature, `WORKFLOW_READ`/`WORKFLOW_MANAGE`): CRUD for `ApprovalWorkflow` with steps (`DEPARTMENT_MANAGER`/`HR_MANAGER`/`COMPANY_ADMIN`, 1–5 steps), unique name (`WORKFLOW_NAME_TAKEN`), delete blocked when leave requests reference it (`WORKFLOW_IN_USE`), audit logs.
  - Localized error codes for leave/workflow in en/bn/hi.

## Next task
- T-012: Payroll: salary components, employee salary, payroll runs/payslips, processing/payment, summaries; `payroll` feature gate (`src/modules/payroll/*`). Free/Starter denied; run computes gross/deductions/net correctly from components; duplicate period blocked; own payslips only; tests.

## Key decisions
- Balance ledger is represented by atomic `LeaveBalance` `usedDays` updates under `SELECT ... FOR UPDATE` inside transactions plus audit logs; cancellation restores used days clamped at zero.
- Leave day calculation uses org working days + holidays; requests cannot cross calendar years; pending requests do not reserve balance, deduction happens atomically at final approval (or immediately for auto-approved types).
- Multi-step approval workflow is only used when the org's plan includes `workflows` (Growth+); Free/Starter get single-step approval. The workflow's first active LEAVE workflow applies to all leave requests.
- Workflow step approval requires exact role match (including COMPANY_ADMIN cannot substitute for an HR_MANAGER step).
