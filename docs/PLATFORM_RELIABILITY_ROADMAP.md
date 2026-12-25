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

### Free database recommendation for this prototype

- Neon Free is the selected no-monthly-cost PostgreSQL option for the research prototype. Its currently published allowance is 1 GB of Postgres storage, 100 compute-hours per project per month, and 5 GB public network transfer per project per month.
- Neon Free compute scales to zero after 5 minutes of inactivity. The project and stored data remain; this is not the same as deleting or pausing the project. If the monthly compute or network allowance is exhausted, database access can be suspended until the allowance resets or the plan is changed.
- These are current plan limits, not a lifetime price or availability guarantee. Re-check the provider's published plan before relying on it.
- Do not cut the production API over from the existing Render database until a full backup has been verified, the data has been restored into Neon, and a test backend has passed health and authentication checks. Keep the Render database unchanged until that validation is complete.

### Encrypted PostgreSQL backup

The workflow creates a PostgreSQL dump, encrypts it with authenticated AES-GCM, uploads only the encrypted dump, downloads it again, verifies its checksum and decryption, and restores it into a disposable PostgreSQL container.

Only two GitHub Actions repository secrets are required for the built-in GitHub artifact fallback:
- `NEUROWEAVE_DATABASE_URL`: the active PostgreSQL provider's external connection URL, including `sslmode=require`.
- `BACKUP_ENCRYPTION_PASSPHRASE`: a unique, high-entropy passphrase of at least 32 characters, stored separately in a password manager or offline vault.

With no S3 credentials configured, the workflow stores the encrypted artifact in GitHub Actions for 7 days. This is a short-term recovery fallback, not permanent storage.

For longer retention, configure all five optional S3-compatible secrets:
- `BACKUP_S3_ENDPOINT_URL`
- `BACKUP_S3_REGION`
- `BACKUP_S3_BUCKET`
- `BACKUP_S3_ACCESS_KEY_ID`
- `BACKUP_S3_SECRET_ACCESS_KEY`

`BACKUP_S3_PREFIX` is an optional repository variable or secret. The workflow uses S3 only when all five S3 values are present; a partial S3 configuration fails visibly. Do not commit database URLs, API keys or passphrases, and never paste them into issues, pull requests or chat.

A successful encrypted upload is still not a complete recovery plan: perform a restore drill into an isolated database and record the result. Keep the decryption passphrase separate from the encrypted backup.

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
