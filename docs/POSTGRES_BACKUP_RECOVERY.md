# NEUROWEAVE PostgreSQL expiry, backup, and restore runbook

This runbook is for the production Render PostgreSQL database used by NEUROWEAVE.

## 1. Remove the Free-database expiry risk

Render Free PostgreSQL databases expire 30 days after creation. An expired database is inaccessible; Render provides a 14-day grace period to upgrade it before deleting the database and its data. Free PostgreSQL does not include managed backups.

- Open the `neuroweave-db` database in the Render Dashboard.
- Check the database's expiry date on its Overview page.
- Upgrade the **database instance itself** to a paid compute plan before the expiry/grace-period deadline. Changing only the workspace plan does not remove Free-instance limits.
- Confirm that the database shows a paid plan and remains Available.
- Do not delete/recreate the database as a substitute for upgrading; that risks data loss and a new connection URL.

Official references:
- https://render.com/docs/free
- https://render.com/pricing
- https://render.com/docs/postgresql-backups

Render's paid PostgreSQL databases have managed point-in-time recovery. The recovery window depends on the Render workspace plan (Hobby: 3 days; Pro or higher: 7 days). Render logical exports are retained for 7 days. Check the current documentation and dashboard before choosing a plan.

## 2. Configure encrypted off-site backups

The GitHub Actions workflow is `.github/workflows/postgres-backup.yml`. It creates a PostgreSQL custom-format dump, encrypts it with authenticated AES-256-GCM (PBKDF2-SHA256 key derivation), uploads it to an S3-compatible private bucket, downloads it again, and verifies the checksum.

Create a **private S3-compatible bucket** with credentials restricted to that bucket. Use a provider and region you control. Then open:

GitHub repository → Settings → Secrets and variables → Actions → New repository secret

Add these seven secrets (never commit them to source control):

| GitHub secret | Value |
| --- | --- |
| `NEUROWEAVE_DATABASE_URL` | Render **External Database URL**, with `sslmode=require` in the query string. Do not use the Internal URL from a GitHub-hosted runner. |
| `BACKUP_S3_ENDPOINT_URL` | S3-compatible provider endpoint URL. |
| `BACKUP_S3_REGION` | Bucket region (use the provider's exact value). |
| `BACKUP_S3_BUCKET` | Exact private bucket name. |
| `BACKUP_S3_ACCESS_KEY_ID` | Bucket-scoped access key ID. |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Matching bucket-scoped secret access key. |
| `BACKUP_ENCRYPTION_PASSPHRASE` | A unique, high-entropy passphrase (at least 32 random characters). Save a recovery copy in a trusted password manager/offline vault. If this is lost, encrypted backups cannot be decrypted. |

Optional repository variable/secret:
- `BACKUP_S3_PREFIX`: object prefix, for example `neuroweave/postgres`. If omitted, the workflow uses this default prefix.

Do not send database URLs, object-storage keys, or the encryption passphrase in chat, email, issues, pull requests, or commits. Store the passphrase separately from the encrypted backup bucket.

## 3. Run and verify the backup

1. Open the GitHub Actions tab.
2. Select **NEUROWEAVE Encrypted Postgres Backup**.
3. Select **Run workflow** on the `main` branch.
4. Require a green run. The job must complete the dump, encrypted upload, downloaded-object checksum verification, authenticated decryption, and disposable PostgreSQL restore.
5. Review the run summary for the encrypted object key and the successful isolated `pg_restore`.

The workflow also runs daily at 18:30 UTC (00:00 Asia/Kolkata). A failed or skipped run is **not** a backup.

## 4. What the restore test proves

The workflow restores the downloaded backup into a disposable PostgreSQL 18 container and checks that `pg_restore` completes successfully. It does not modify the production database.

For disaster recovery, keep both:
- the Render-managed PITR/export recovery path (after moving to a paid database plan); and
- the encrypted off-site backup, with the passphrase kept separately.

Periodically perform a controlled recovery drill into a separate, non-production database before depending on the backup process.

## 5. Current known blocker

The workflow intentionally stops before connecting to the database if any required GitHub secret is absent. This prevents a false green status. A successful production smoke test proves current frontend/API/database health, but does **not** prove that a backup exists.
