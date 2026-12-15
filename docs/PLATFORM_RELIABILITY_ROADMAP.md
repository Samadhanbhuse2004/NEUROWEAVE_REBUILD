# NEUROWEAVE Platform Reliability and Release Checklist

## Current deployment shape

- Next.js frontend under `frontend/`, intended for Vercel.
- FastAPI backend under `backend/`, configured for Render.
- PostgreSQL for application metadata.
- EEG-only active product scope. MRI and Blood API routes are not registered.
- The legacy GitHub Pages workflow redirects to the Vercel application; it does not host the server-side API proxy.

A green source-code CI run is not proof that the Production frontend, Render service, PostgreSQL instance, cookies or external storage are healthy. Verify the actual deployments after a release.

## Feature and storage flags

- `ENABLE_EEG_ANALYSIS=true` enables temporary EEG processing.
- `ENABLE_UPLOADS=false` keeps the public Vault upload flow disabled.
- `VAULT_STORAGE_BACKEND=s3` and complete private object-store credentials are required before production uploads can be enabled.
- `ENABLE_RESEARCH_INSPECTION` and `ENABLE_OCR` are legacy compatibility settings and must remain disabled; MRI/Blood endpoints are not part of the active API.

Never enable private uploads against ephemeral local filesystem storage in Production.

## Authentication safeguards

The backend uses password hashing, server-side revocable sessions, HTTP-only session cookies and CSRF verification for cookie-authenticated writes. Failed password sign-in attempts are limited to five failures per normalized account identifier in a 15-minute window.

The limiter is currently in-process. It protects a single running process but is not a distributed rate-limiting service. A production release must also configure edge/WAF rate limits, abuse monitoring and alerting. Registration abuse, account recovery and email verification need separate operational controls before opening the system to broad public use.

## Database backup and recovery

The encrypted PostgreSQL backup workflow creates a database dump, encrypts it with authenticated AES-GCM, verifies decryption and uploads the encrypted object to the configured private S3-compatible bucket.

Required GitHub Actions secrets:
- `NEUROWEAVE_DATABASE_URL`
- `BACKUP_S3_ENDPOINT_URL`
- `BACKUP_S3_REGION`
- `BACKUP_S3_BUCKET`
- `BACKUP_S3_ACCESS_KEY_ID`
- `BACKUP_S3_SECRET_ACCESS_KEY`
- `BACKUP_ENCRYPTION_PASSPHRASE`
- `BACKUP_S3_PREFIX` is optional.

The workflow now fails with an explicit error and step summary if required secrets are missing. Configure secrets in the GitHub repository settings; never commit them or paste them into source files. A successful encrypted upload is still not a complete recovery plan: perform a restore drill into an isolated database and record the result.

Confirm the actual Render database plan, retention window and recovery support in the provider dashboard before storing any user data. Do not treat a short-lived/free database plan as durable storage.

## CI quality gates

GitHub Actions checks:
- Frontend TypeScript typecheck and Next.js production build.
- Frontend production-server smoke test, including the retired MRI/Blood redirect routes.
- Backend dependency consistency and Python package audit.
- Backend unit/API tests.
- Backend Docker image build and API health smoke test.

The repository's `main` branch currently has no required-status-check protection configured. Before production releases, enable branch protection and require the frontend and backend CI checks.

## Production release checklist

1. Confirm the Vercel project is linked to `Samadhanbhuse2004/NEUROWEAVE_REBUILD`, with `frontend/` as its root directory and the intended Production branch.
2. Confirm the Render API service and PostgreSQL resource are the intended Production resources.
3. Verify `PUBLIC_APP_ORIGIN`, `CORS_ORIGINS`, secure cookies and same-origin API proxy settings.
4. Confirm `ENABLE_EEG_ANALYSIS` is intentional and `ENABLE_UPLOADS` remains false until durable storage/recovery is approved.
5. Configure and run the encrypted database backup; complete an isolated restore drill.
6. Review CI checks for the exact commit being released.
7. Test sign-in, workspace selection, EEG CSV/EDF analysis, Vault-disabled state and retired routes in the deployed environment.
8. Inspect runtime errors and backend health after release.
9. Keep synthetic or de-identified test files only. Do not use the prototype for clinical decisions.

## Known limitations

- Production Vercel/Render health cannot be inferred from GitHub CI alone.
- The public deployment's persistent Vault uploads are intentionally disabled.
- The Copilot has no source files to analyze until supported EEG files are stored in a configured private Vault.
- In-process login throttling does not replace a distributed WAF.
- File and organization audit coverage, retention workflows, malware scanning, backup restoration and operational incident procedures require further production work.
