# HANDOFF.md

## Current status
- Phase: Phase 3 — Engagement & Insight (T-016 DONE); next T-017
- Latest commit: pending T-016 commit
- Verification: T-016 `typecheck`, `lint`, `npx vitest run tests/notifications-audit.test.ts` — 4/4 passing.

## Completed work
- T-001..T-016 done. T-016 adds:
  - Notifications module `/api/v1/notifications/*` (`NOTIFICATION_READ`, available to all organization roles), always scoped to the authenticated user and organization:
    - `GET /notifications`: paginated, sortable (`createdAt`/`readAt`/`type`), filters `unreadOnly`, `type`, `search` (title/message), inclusive `from`/`to` date range; response includes `isRead`, `readAt`, `data`.
    - `GET /notifications/unread-count`: returns `{ unreadCount }`.
    - `PATCH /notifications/:id/read`: marks own notification read (idempotent); foreign/missing notifications return 404 `NOTIFICATION_NOT_FOUND`.
    - `PATCH /notifications/read-all`: marks all own unread notifications read and returns `{ updatedCount }`.
    - `DELETE /notifications/:id`: deletes own notification only; foreign/missing return 404 `NOTIFICATION_NOT_FOUND`.
  - Audit logs module `/api/v1/audit-logs/*` gated by `requireFeature("audit_logs")` (Business/Enterprise only; Growth/Starter/Free return 403 `FEATURE_NOT_AVAILABLE`) and `AUDIT_READ` (COMPANY_ADMIN/HR_MANAGER; managers/employees get 403 `FORBIDDEN`):
    - `GET /audit-logs`: tenant-scoped paginated listing with filters `action`, `entityType`, `entityId`, `actorUserId`, `search` (action/entity/userAgent/actor name/email), inclusive `from`/`to` date range; sortable by `createdAt`/`action`/`entityType`; includes actor summary and metadata.
    - `GET /audit-logs/:id`: tenant-scoped detail; other tenants' logs return 404 `AUDIT_LOG_NOT_FOUND`.
  - Added localized `NOTIFICATION_NOT_FOUND` and `AUDIT_LOG_NOT_FOUND` codes in en/bn/hi.
  - Tests cover own-only notification access, read/unread/delete/read-all flows, pagination/filters/date boundaries, Growth gate vs Business access, permission checks, tenant isolation, and invalid date ranges.

## Next task
- T-017: Analytics: dashboard core metrics, basic reports, advanced analytics (growth, attendance/absence/punctuality, leave utilization, payroll costs, recruitment funnel, performance) date-filtered and tenant-scoped (`src/modules/analytics/*`, `src/modules/reports/*`). Aggregates reflect real DB data; date boundaries correct; plan/feature gates; tenant isolation; tests.

## Key decisions
- Notification endpoints never accept a user or organization identifier from the request; every query uses `auth.userId` and the authenticated organization.
- `unreadOnly=true` filters to unread notifications; omitted/`false` returns all notifications. Date range `from`/`to` is inclusive in UTC days (`gte from 00:00`, `lt to + 1 day`).
- Audit logs are read-only and immutable via API; listing and detail are tenant-scoped with the same inclusive UTC date range semantics.
- Routes for audit logs evaluate feature entitlement before permission, so non-Business plans receive `FEATURE_NOT_AVAILABLE`; Business+ roles without `AUDIT_READ` receive `FORBIDDEN`.
