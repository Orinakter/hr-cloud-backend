# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-014 DONE); next T-015
- Latest commit: pending T-014 commit
- Verification: T-014 `typecheck`, `lint`, `npx vitest run tests/performance.test.ts` — 6/6 passing.

## Completed work
- T-001..T-014 done. T-014 adds:
  - Performance `/api/v1/performance/*` gated by `requireFeature("performance")` (Free/Starter denied with `FEATURE_NOT_AVAILABLE`).
  - Performance reviews (`/reviews`, `PERFORMANCE_READ`/`PERFORMANCE_MANAGE`):
    - Create (reviewer defaults to actor), update and delete drafts, submit (DRAFT→SUBMITTED with submittedAt), complete (SUBMITTED→COMPLETED with completedAt); invalid transitions/edit/delete states 409 `PERFORMANCE_REVIEW_INVALID_STATE`.
    - List with employee/department/cycle/status/year filters, sorting, pagination; detail.
    - Manager/department scope via `buildScopedEmployeeWhere` and `resolveEmployeeInScope`; out-of-scope management returns 403 `PERFORMANCE_SCOPE_FORBIDDEN`, scoped reads hide records (404).
    - `GET /reviews/me` (`PERFORMANCE_SELF`): own SUBMITTED/COMPLETED reviews only; `GET /reviews/:id`: employees see own non-draft, managers see scoped, admins/HR see all.
  - Goals (`/goals`, `PERFORMANCE_READ`/`PERFORMANCE_MANAGE`):
    - Create/update/delete within scope; progress 0–100; status derived from progress (0 NOT_STARTED, 1–99 IN_PROGRESS, 100 COMPLETED); setting COMPLETED forces 100; list filters employee/department/status/search; detail.
    - `GET /goals/me` (`PERFORMANCE_SELF`); `PATCH /goals/:id/progress` (`PERFORMANCE_SELF`) strictly own goals only (foreign goal 404 `PERFORMANCE_GOAL_NOT_FOUND`); cancelled goals cannot be progress-updated (409 `PERFORMANCE_GOAL_INVALID_STATE`).
  - Feedback (`/feedback`, `PERFORMANCE_READ`/`PERFORMANCE_MANAGE`):
    - Create/update/delete within scope with optional reviewId validated against the same employee; list filters employee/department/review/type; detail.
    - `GET /feedback/me` (`PERFORMANCE_SELF`) shows feedback received by own employee; `GET /feedback/:id` allows own feedback or scoped read.
  - Localized performance error codes in en/bn/hi.

## Next task
- T-015: Cloudinary documents: Multer validation, magic-byte/MIME/ext checks, private/public delivery, signed download, replace/delete cleanup, storage limit, avatar update (`src/modules/documents/*`, `src/lib/cloudinary.ts`). Invalid type/size rejected; storage limit enforced; private doc not exposed publicly; signed download authorized; delete cleans Cloudinary; tests (mocked) + real upload check.

## Key decisions
- All performance read/write endpoints resolve employee scope through shared `performance.scope.ts`; employees lack `PERFORMANCE_READ` and therefore only access self endpoints/detail by ownership.
- Manager scope includes self, direct reports (`managerId`), and same department (same semantics as employee scope elsewhere).
- Review lifecycle is strictly DRAFT→SUBMITTED→COMPLETED; only DRAFT is editable/deletable.
- Goal status is derived from progress unless explicitly set; employee progress endpoint disallows cancelled goals.
