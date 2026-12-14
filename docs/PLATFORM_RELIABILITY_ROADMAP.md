# NEUROWEAVE platform reliability and research roadmap

Updated: 2026-12-14

This document records the implementation boundary and the next engineering steps. NEUROWEAVE is a student research/education prototype, not a clinical product or medical device.

## Changes in this revision

- Backend CI now builds the same Docker image used by Render and starts it with a temporary SQLite database to verify `/api/v1/health` and the migration/boot path. This catches container startup regressions before Render auto-deploys.
- Added an optional nightly PostgreSQL backup workflow. When its GitHub Actions secrets are configured, it creates a custom-format `pg_dump`, encrypts it with authenticated AES-256-GCM using a separately held passphrase, verifies decryption and the PostgreSQL archive listing, then uploads it to a private S3-compatible backup bucket.

- Added a private S3-compatible Vault storage adapter. It stores randomized per-user object keys, keeps bucket access server-side, streams authenticated downloads, and quarantines objects while database deletion is committed. Production uploads fail closed unless an S3-compatible backend and credentials are configured.

- Added a non-blocking client-side session check to the Next.js application shell. The public UI renders immediately; on protected routes, a confirmed 401/403 redirects to `/account`. Network, CORS, cold-start or 5xx failures never blank the entire app. All private data and operations remain protected by backend authorization.
- The account page now presents registration and sign-in as the entry flow, asks new users to choose Patient / Individual or Lab / Researcher, and redirects successful sign-ins to the workspace hub.
- The Account page exposes GitHub and LinkedIn sign-in only. A provider is shown as available only after both backend credentials are configured. Google OAuth compatibility remains in the backend but its website option is intentionally hidden.
- Existing backend account, session, researcher-organization, membership and audit tables remain the source of truth. The client must never grant roles by itself.

## Known deployment constraints (do not bypass)

- The primary application is a Next.js app intended to run on Vercel from the repository's `frontend/` root. The Vercel Next.js route handlers proxy authentication and ordinary API calls to the Render FastAPI service; rewrite rules stream larger EEG, MRI, Blood and Vault upload requests directly to Render. GitHub Pages is a legacy redirect/compatibility address, not the primary application host. A static GitHub Pages export cannot run the server-side proxy.
- The configured Render Blueprint uses a Free web service and sets `ENABLE_UPLOADS=false`. The Vault upload API is therefore intentionally disabled.
- Render documents that Free web services have an ephemeral filesystem and do not support persistent disks. Files written to local storage can be lost on restart, spin-down or redeploy. The Vault adapter defaults to local filesystem storage for development and supports a private S3-compatible object store for production. The Render Blueprint has not been provisioned with a bucket or its credentials; enabling uploads now would still risk data loss.
- The current Render free Postgres offering is also time-limited and has no backups. It is suitable for demos, not a dependable store for real medical records.
- EEG, MRI and blood PDF analysis endpoints currently process files temporarily and explicitly return `storage: not_persisted`. This is separate from the private Vault.
- A working email/password account does not mean that file storage is enabled. Keep Vault uploads disabled until durable object storage or an appropriately persistent service is configured and tested.

## Render runtime and database recovery operations

The Render Blueprint remains on the Free plan until an account owner explicitly approves paid compute. The backend CI Docker smoke test validates the image and local boot/health path; it does not prove that the Render service is currently deployed or healthy. Confirm the deployed service's commit and `/api/v1/health` from the Render dashboard after each release.

Render Free web services spin down after 15 minutes without inbound traffic and lose local filesystem changes on restart, spin-down or redeploy. Free Render Postgres expires 30 days after creation and has no native backups. These limits cannot be removed by application code.

### Optional encrypted PostgreSQL backup workflow

The scheduled GitHub Actions workflow `.github/workflows/postgres-backup.yml` runs daily at midnight India time and can also be started manually. It skips safely until the following GitHub repository Actions secrets are configured:

- `NEUROWEAVE_DATABASE_URL`: Render PostgreSQL external connection string (use the external URL reachable from GitHub-hosted runners).
- `BACKUP_S3_ENDPOINT_URL`: S3-compatible endpoint, for example the Cloudflare R2 account endpoint.
- `BACKUP_S3_REGION`: provider region (Cloudflare R2 uses `auto`).
- `BACKUP_S3_BUCKET`: a separate private backup bucket, not the Vault file bucket.
- `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY`: a bucket-scoped write credential.
- `BACKUP_ENCRYPTION_PASSPHRASE`: a strong, unique passphrase. Store it separately in a password manager; loss of this value makes backups unrecoverable.
- Optional `BACKUP_S3_PREFIX`: object prefix; defaults to `neuroweave/postgres`.

The workflow does not print the connection string or credentials. It encrypts the dump with AES-256-GCM before upload and verifies the uploaded object's size and checksum metadata. Configure a provider-side lifecycle policy on the private backup bucket (for example, retain a rolling 90-day window) and periodically perform a real restore drill into a separate database.

This backup is a recovery measure, not a substitute for durable managed PostgreSQL. Free Postgres can still expire; restoring requires creating a replacement database and applying the backup. For production use, move the database to a paid Render Postgres plan with managed backups/PITR, or to another managed Postgres service with an explicit backup and restore policy.

## Authentication and session design

- The global UI gate is intentionally non-blocking so a cold-starting or temporarily unavailable API does not blank the public interface. It is a navigation convenience only, never an authorization boundary. In the Vercel deployment, browser requests use the same-origin Next.js proxy; private API endpoints must still reject unauthenticated requests even if the client renders a workspace shell.

Current implementation:
- Email/password registration and sign-in.
- Password hashes (Argon2/bcrypt support).
- Random opaque server-side sessions stored as hashes in the database.
- HttpOnly session cookie, CSRF token for state-changing requests.
- Patient and Researcher account types; backend checks researcher-only organization operations.
- Membership roles and organization-management audit events.

Before enabling external users:
1. Keep authentication behind the same-origin Vercel route handler. Verify that the session `Set-Cookie` header is forwarded unchanged, that cookie flags are `HttpOnly; Secure`, and that CSRF checks protect state-changing requests. Do not move auth calls to a separate browser-visible API origin without retesting cross-site cookie behavior.
2. The website exposes GitHub and LinkedIn OAuth through the Authorization Code flow. The backend retains Google compatibility, but Google is hidden from the website UI. Store provider client secrets only in backend environment secrets. Validate callback URLs exactly; never put client secrets in frontend variables. Add PKCE and OIDC nonce validation before expanding external provider access.
3. Add email verification, password reset, login rate limiting, session rotation/revocation UI, account deletion and security-event logging.
4. Add automated tests for login, logout, expired sessions, CSRF, CORS, cookie behavior on Safari/Firefox/Chrome, role boundaries and direct API access.
5. Ensure all workspace API calls include credentials and all mutating calls include CSRF protection. Do not rely on client-side route gating as the authorization boundary.

OAuth provider setup requires administrator-owned credentials for the visible providers:
- GitHub OAuth App Client ID/Secret and approved HTTPS callback URL.
- LinkedIn OAuth application Client ID/Secret and approved HTTPS callback URL.

Google credentials are not required for the current website UI. They are only relevant if Google sign-in is intentionally re-enabled later.
No credentials are committed to the repository.

## Durable data architecture

Recommended separation:
- PostgreSQL: users, verified identities, roles, organizations, consents, file metadata, analysis jobs/results, provenance and audit events.
- Private S3-compatible object storage (for example, Cloudflare R2 or AWS S3): original uploads and generated artifacts. Use private buckets, short-lived signed URLs, encryption, lifecycle/retention rules and per-user authorization checks.
- Worker queue: long-running OCR, EEG, MRI and ML jobs; store job state and immutable analysis provenance in Postgres.
- Backups and restore drills: encrypted database backups plus object versioning/replication where available.

Before enabling Vault uploads:
- Provision a private S3-compatible bucket, configure `VAULT_STORAGE_BACKEND=s3`, `OBJECT_STORAGE_ENDPOINT_URL` (when required), `OBJECT_STORAGE_REGION`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY` and `OBJECT_STORAGE_PREFIX` as Render environment secrets. Do not simply set `ENABLE_UPLOADS=true` on the ephemeral filesystem.
- Enforce per-file and per-account quotas, allowed MIME/signature checks, malware scanning where appropriate, safe filenames, upload size limits, private access and delete propagation.
- Add consent/retention settings, export and deletion workflows, access audit events and operational monitoring.
- Run the authenticated upload → list → download → delete test sequence, verify objects survive deployment/restart, and verify PostgreSQL backups/restore before enabling the Vault for persistent records.
- Keep identifiable patient data out of the student demo until a formal privacy/security review and applicable legal requirements are addressed.

## File ingestion and analysis improvements

- Use a single authenticated upload client with session preflight, CSRF handling, request IDs, progress, cancellation, retry policy and clear errors.
- Preserve original file hashes, source format, parser version, parameters, timestamps, sampling rate/units, source page/series and warnings.
- Distinguish temporary analysis from saved Vault records in every screen and API response.
- For scanned PDFs, expose OCR availability and per-field confidence; require human verification of values, units and reference intervals.
- For MRI, keep technical metadata and previews separate from radiological interpretation; support DICOM series validation and orientation checks.
- For EEG, validate sampling rate, channel labels, units, montage and annotations; show artifact/quality flags and processing parameters.

## Current product scope after AI removal

- The active application has no AI Assistant, Research Copilot, LLM endpoint or model-provider configuration.
- EEG, MRI and Blood modules run their documented deterministic technical processing or extraction pipeline only.
- Any future advanced analysis feature would need a separate product decision, validation plan, privacy review and explicit approval before it is added.
- Research work in this prototype should focus on source quality, reproducible processing parameters, dataset licences, patient-level separation, provenance and manual review.

## Deployment and release checks

- Keep the Vercel project linked to `SamadhanBhuse2004/NEUROWEAVE_REBUILD` with its root directory set to `frontend/` and production branch set to `main`.
- Verify the exact commit, preview build and project domains before promoting a production deployment. Never attach the public domain to a project built from a different repository.
- Keep the FastAPI backend on the configured Render service. Check `/api/v1/health` and database status after a backend deploy; a running web process does not prove that PostgreSQL is healthy.
- Current repository CI: frontend TypeScript check and Next.js production build pass on `main`; backend tests and dependency audit passed on the latest backend-code commit. Re-run backend CI whenever `backend/**` changes.

## Acceptance checklist

- [ ] Fresh browser visit opens the sign-in/register screen.
- [ ] Registering as Patient opens Patient workspace; Researcher opens Research workspace.
- [ ] Signed-out direct visits to every protected route are redirected to sign-in.
- [ ] Signed-in direct visits survive refresh and browser navigation.
- [ ] Expired/revoked sessions show a clear sign-in message, not a raw authorization error.
- [ ] CORS, cookies and CSRF pass tests in Chrome, Firefox and Safari.
- [ ] Uploads remain visibly disabled until durable private storage is configured.
- [ ] Upload/list/download/delete survive redeploy and restore tests before production use.
- [ ] All file processing reports whether content was stored or temporarily processed.
- [ ] EEG/MRI/Blood technical outputs retain parser version, processing parameters, source provenance and human-review status.
- [ ] Automated frontend build, backend tests, dependency audit and security checks pass.

## References

- Render Free service limitations: https://render.com/docs/free
- Render persistent disks: https://render.com/docs/disks
- Google OAuth web-server flow: https://developers.google.com/identity/protocols/oauth2/web-server
- Google OAuth security policies: https://developers.google.com/identity/protocols/oauth2/policies
