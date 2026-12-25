# NEUROWEAVE PostgreSQL expiry, encrypted backup, and migration runbook

This runbook covers the Render PostgreSQL database used by NEUROWEAVE. Do not delete or recreate the current database while a backup or migration is in progress.

## 1. Choose how to remove the 30-day expiry risk

### Option A — Keep Render PostgreSQL and upgrade the database instance

Render Free PostgreSQL expires 30 days after creation. After expiry the database is inaccessible; there is a 14-day window to upgrade before Render deletes the database and its data. Free databases do not include managed backups.

- In Render, open the `neuroweave-db` database and check its Overview page for the exact expiry date.
- Upgrade the **database instance itself**, not just the Render workspace plan.
- Current Render pricing lists paid PostgreSQL starting at US$6/month; confirm the size and price shown in your own dashboard before upgrading.
- Paid Render PostgreSQL includes managed PITR; the recovery window depends on the workspace plan.

This is the simplest option because the application can keep its existing database host and connection setup.

### Option B — Move to Neon Free (best no-monthly-fee alternative)

Neon Free currently includes 1 GB Postgres storage per project, 100 compute-hours per month, and 5 GB public network transfer. Compute automatically scales to zero after five minutes of inactivity. Reaching Free quotas suspends compute until the next billing period or plan change; the documented quota behaviour does not delete stored data. Free history retention is only six hours, so it is not a substitute for daily external backups.

- Create a Neon Free project and a new empty database.
- Keep the current Render database running.
- First create and verify a complete encrypted backup using Section 2.
- Export from Render and restore into Neon using the migration commands in Section 5.
- Verify the restored schema and application sign-in through a separate test deployment or controlled maintenance window.
- Only then change the Render API service's `DATABASE_URL` to the Neon connection URL and redeploy.
- Keep the original Render database until the new connection has passed health, login, and data checks. Do not delete it during the migration.

Neon Free plan limits and history retention:
- https://neon.com/docs/introduction/plans
- https://neon.com/docs/postgres/backup-restore/history-window

### Other free options

- Supabase Free offers 500 MB per project, but may pause projects after a week of low activity and does not include automatic daily database backups.
- Railway Free includes a 0.5 GB volume and a monthly usage credit; services stop when the credit is exhausted. It is not a guaranteed always-on database.

For this application, Neon Free is the closest no-monthly-fee alternative to Render Free without a fixed 30-day database deletion date. It still needs external encrypted backups and quota monitoring.

## 2. Encrypted backup choices

The GitHub Actions workflow is `.github/workflows/postgres-backup.yml`. It creates a PostgreSQL custom-format dump, encrypts it using authenticated AES-256-GCM with PBKDF2-SHA256 key derivation, downloads the stored ciphertext, decrypts it, and restores it into a disposable PostgreSQL 18 container. The production database is never used as a restore target.

### Choice 1 — GitHub Actions encrypted artifact (no extra storage account)

The workflow now uses this fallback automatically when none of the S3 credentials are configured.

Only these two GitHub Actions repository secrets are required:

| Secret | Value |
| --- | --- |
| `NEUROWEAVE_DATABASE_URL` | The **active production PostgreSQL provider's external connection URL**, including `sslmode=require`. It is currently the Render External Database URL; after a verified migration, replace it with the Neon connection URL. Use an external URL because the GitHub-hosted runner is outside the provider's private network. |
| `BACKUP_ENCRYPTION_PASSPHRASE` | A unique high-entropy passphrase of at least 32 characters. Keep a recovery copy in a password manager or offline vault. |

The encrypted artifact is retained for **7 days**. This is a short-term recovery fallback, not a permanent archive. GitHub Free includes only **500 MB of Actions artifact storage**, shared with GitHub Packages; a daily dump kept for a week can still exceed that allowance if the database is large. Monitor the artifact size and keep only encrypted ciphertext in this public repository. Artifact downloads are available to people with repository read access, so never upload a plaintext dump. Keep the decryption passphrase private and separate. For ongoing daily backups or longer retention, prefer the private Cloudflare R2 option below.

### Choice 2 — Cloudflare R2 private bucket (recommended for longer retention)

R2 is S3-compatible, so the existing workflow can use it without changing the dump or encryption code. Current R2 Standard free usage includes 10 GB-month storage, 1 million Class A requests, 10 million Class B requests, and free egress each month. Usage above the free allowance can be billed; review the current pricing before enabling it.

- Create a private R2 bucket.
- Create an API token restricted to that bucket's Object Read and Object Write permissions.
- Use the R2 S3 endpoint shown in the Cloudflare dashboard: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
- Use region `auto`.

Add the following five additional GitHub Actions repository secrets:

| Secret | Value |
| --- | --- |
| `BACKUP_S3_ENDPOINT_URL` | R2 S3 endpoint URL |
| `BACKUP_S3_REGION` | `auto` |
| `BACKUP_S3_BUCKET` | Exact private bucket name |
| `BACKUP_S3_ACCESS_KEY_ID` | Bucket-scoped access key ID |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Matching secret access key |

Optional repository variable: `BACKUP_S3_PREFIX`, for example `neuroweave/postgres`.

When all five S3 secrets are present, the workflow uses R2. When none are present, it uses the 7-day GitHub artifact fallback. A partially configured S3 set fails visibly rather than silently changing backup destinations. Configure an R2 lifecycle expiration rule (for example, 30 or 60 days) so daily backup objects do not accumulate indefinitely and exceed the free 10 GB-month storage allowance.

R2 official documentation:
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/r2/get-started/s3/

### Choice 3 — Local encrypted backup (no cloud account or recurring storage)

For a one-time or manual backup without GitHub Actions secrets or an R2 bucket, use the repository scripts with Docker and the open-source `age` utility:

```bash
# Install Docker and age first. Set the Render External Database URL only
# in this local terminal; include sslmode=require and do not commit it.
export NEUROWEAVE_DATABASE_URL='postgresql://...external-render-url...?sslmode=require'
bash scripts/backup-postgres-encrypted.sh

# Restore into a NEW, EMPTY test database (for example, a new Neon project).
export TARGET_DATABASE_URL='postgresql://...new-empty-target...?sslmode=require'
bash scripts/restore-postgres-encrypted.sh $HOME/neuroweave-backups/neuroweave-YYYYMMDDTHHMMSSZ.dump.age
```

The backup script creates a PostgreSQL 18 custom-format dump, encrypts it with an `age` passphrase, decrypts a temporary verification copy, verifies the PostgreSQL archive and writes a SHA-256 checksum. It removes temporary plaintext files on exit. The restore script verifies the checksum, decrypts the backup, refuses to restore if the target public schema already contains tables, restores into that empty target and confirms `public.users` exists. It never points the restore at Render unless you explicitly set that URL as the target, so use a separate empty test database for the first restore drill.

Keep the `.age` file and its `.sha256` file together. Store the passphrase separately in a password manager or offline safe. Copy the encrypted pair to at least two locations (for example, your computer and an external drive kept separately). This method is manual, not scheduled, and has no cloud durability; run it before the Render expiry and after important data changes. On Windows, run it from WSL or Git Bash with Docker Desktop, Bash, `age` and `shasum` available.

This method still requires the Render External Database URL on your own computer. Without a database connection URL, no provider, script or workflow can extract a real database backup.

Never commit database URLs, API keys or encryption passphrases to the repository. Do not send them in chat, email, issues, pull requests, or commits.

## 3. Configure and run the backup

1. Open GitHub repository → Settings → Secrets and variables → Actions.
2. Add the two required secrets from Choice 1. For now, use the existing Render database URL; switch this secret to Neon only after a verified restore and controlled application cutover. Do not paste their values into source files.
3. (Optional) Add all five R2 secrets from Choice 2 for longer-retention object storage.
4. Open Actions → **NEUROWEAVE Encrypted Postgres Backup** → Run workflow on `main`.
5. Require a green run. It must finish the database dump, authenticated encryption, storage upload, download checksum verification, decryption, and isolated PostgreSQL restore.
6. Confirm the run summary reports the backup target, backup reference, successful `pg_restore`, and the restored `public.users` table.

The scheduled workflow runs daily at 18:30 UTC (00:00 Asia/Kolkata). A failed or skipped run is **not** a backup. The workflow intentionally fails when either required base secret is missing.

## 4. What the restore test proves

The workflow restores the downloaded encrypted backup into a disposable PostgreSQL 18 container and checks that `pg_restore` completes and `public.users` exists. It does not modify the production database.

For recovery, keep:
- the encrypted backup (GitHub artifact for 7 days or R2 according to your bucket lifecycle policy); and
- the encryption passphrase stored separately.

Perform a manual restore drill periodically into a separate, non-production database. Do not test by restoring over the live database.

## 5. Safe one-time migration from Render to Neon

A guarded GitHub Actions workflow is also provided at .github/workflows/render-to-neon-migration.yml. It is manual-only and does not run on pushes or schedules.

Before dispatching it, configure these repository secrets:
- NEUROWEAVE_DATABASE_URL: keep this set to the Render External Database URL while migrating.
- NEON_TARGET_DATABASE_URL: the new Neon database's direct (non-pooled) connection URL, with sslmode=require.

First run the encrypted backup workflow and confirm it is green. Then stop the Render API service or enable maintenance mode so application writes are paused. Open Actions → NEUROWEAVE Render to Neon migration → Run workflow, and select yes for both the successful-backup and paused-source confirmations. The workflow refuses a non-empty Neon target, streams the database dump directly to Neon without retaining a plaintext dump artifact, and compares public table names and exact row counts. It does not change Render's DATABASE_URL or delete the source database.

After a successful migration, test a separate backend against Neon before changing the Render API service's DATABASE_URL. Only after the application cutover is verified should NEUROWEAVE_DATABASE_URL be changed to the Neon URL for future encrypted backups.

Only do this after the backup from Section 3 has passed its isolated restore test. Run these commands on your own computer or a trusted environment. Keep both URLs in local environment variables; never paste them into GitHub issues or chat.

```bash
export RENDER_SOURCE_URL='postgresql://...external-render-url...?sslmode=require'
export NEON_TARGET_URL='postgresql://...neon-url...?sslmode=require'

# Export the current Render database in PostgreSQL custom format.
pg_dump --no-owner --no-privileges --format=custom \
  --dbname="$RENDER_SOURCE_URL" --file=neuroweave-render.dump

# Validate the dump archive before using it.
pg_restore --list neuroweave-render.dump

# Restore into the new, empty Neon database. Do not add --clean or point this at Render.
pg_restore --exit-on-error --no-owner --no-privileges \
  --dbname="$NEON_TARGET_URL" neuroweave-render.dump

# Check that the expected application tables exist.
psql "$NEON_TARGET_URL" -v ON_ERROR_STOP=1 \
  -c "SELECT to_regclass('public.users') AS users_table;"
```

Before switching the hosted API:
- Check that the expected tables and row counts exist in Neon.
- Deploy a test backend pointed at Neon and verify `/api/v1/health`, sign-in, sign-out, and a harmless EEG API test.
- Update the Render API service's `DATABASE_URL` only after the test passes, then redeploy and verify again.
- Keep the old Render database unchanged until the new environment has been proven stable and a fresh encrypted backup has succeeded.

## Official provider references

- Render Free limits: https://render.com/docs/free
- Render pricing and paid Postgres: https://render.com/pricing
- Neon Free limits: https://neon.com/docs/introduction/plans
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare R2 S3 API: https://developers.cloudflare.com/r2/get-started/s3/
