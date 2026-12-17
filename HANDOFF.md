# HANDOFF.md

## Current status
- Phase: Phase 2 — Core HR (T-015 DONE); next T-016
- Latest commit: pending T-015 commit
- Verification: T-015 `typecheck`, `lint`, `npx vitest run tests/documents.test.ts` — 5/5 passing; `npm run cloudinary:check` passed against the configured Cloudinary account (real upload, signed private download HTTP 200, delete).

## Completed work
- T-001..T-015 done. T-015 adds:
  - Cloudinary adapter `src/lib/cloudinary.ts`: lazy config with 503 `CLOUDINARY_NOT_CONFIGURED` when env is missing; `uploadAsset` via `upload_stream` with generated IDs and rollback-friendly result normalization; `deleteAsset` treating `not found` as success; `createSignedAssetUrl` using `private_download_url` with short-lived expiry.
  - Documents module `/api/v1/documents/*` gated by `requireFeature("documents")`; upload routes use `uploadRateLimiter`.
  - Multer memory uploads: `file` field, 10 MB documents / 5 MB avatars, `LIMIT_FILE_SIZE` maps to 413 `FILE_TOO_LARGE`; missing file returns 400 `FILE_REQUIRED` before body validation.
  - Magic-byte validation via `file-type` plus declared MIME and extension allowlist: JPEG/PNG/GIF/WebP, PDF, DOCX, legacy DOC (CFB signature); mismatches/unsupported types return 400 `INVALID_FILE_TYPE`.
  - `POST /documents` supports optional `name`, `category`, `visibility` (default `PRIVATE`), `employeeId` or `applicantId` (mutually exclusive); target is validated in the tenant and within actor scope; private documents use Cloudinary `type: "private"`, store `secureUrl: null`, and never expose their public ID; public documents use `type: "upload"`.
  - `GET /documents` paginated/filterable by category, visibility, employee, applicant, uploader and search; scoped by employee scope plus uploader ownership; `GET /documents/:id` and `GET /documents/:id/download` are scope-checked (foreign docs return 404 `DOCUMENT_NOT_FOUND`), and download returns a 5-minute signed Cloudinary URL.
  - `PATCH /documents/:id` updates name/category; `PUT /documents/:id/file` replaces the file with storage delta check, Cloudinary upload, transactional DB update and audit, then destroys the old asset; `POST /documents/avatar` updates `User.avatarUrl`/`avatarPublicId` with old-avatar cleanup.
  - `DELETE /documents/:id` requires `DOCUMENT_DELETE` (admin/HR), deletes the Cloudinary asset (404-safe), removes the DB row and writes an audit log.
  - Storage limits enforced through `assertStorageLimit` before upload and again inside the transaction; DB failures roll back the newly uploaded Cloudinary asset.
  - Added `scripts/cloudinary-check.ts` (`npm run cloudinary:check`) and localized document/Cloudinary error codes in en/bn/hi.

## Next task
- T-016: Notifications (list/unread/read/delete) + audit log listing (feature gate) + pagination (`src/modules/notifications/*`, `src/modules/audit-logs/*`). User only sees own notifications; audit list gated to Business+; pagination/filtering; tests.

## Key decisions
- Document files are stored under `hr-cloud/${organizationId}/documents` or `/avatars` with random UUID public IDs; original filenames are never used in Cloudinary identifiers.
- Private documents always use Cloudinary private delivery and are only reachable through authorized signed API download links; public documents return their secure URL in responses.
- Document scope is admins/HR org-wide; department managers and employees see documents they uploaded plus documents attached to employees within their employee scope; applicant documents are org-scope only.
- Uploads validate before touching Cloudinary, check storage limits both pre-upload and transactionally, and clean up the new asset if the DB transaction fails; replacement/delete/avatar flows destroy superseded assets best-effort.
- Avatar uploads are self-service (`DOCUMENT_SELF`), image-only, and do not count against document storage limits (they are not Document rows).
