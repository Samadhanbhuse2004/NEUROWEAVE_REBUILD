# NEUROWEAVE — EEG Research Workspace

NEUROWEAVE is a student-built neuroscience research prototype focused on EEG recording organisation, signal inspection and evidence-linked research summaries. It is educational software, not a medical device.

## Current scope

The active product scope is **EEG only**. MRI and Blood-report options have been removed from the public application and their API routes are no longer registered.

- **EEG Signal Lab:** authenticated, temporary analysis of CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF/FIF.GZ, embedded-data EEGLAB SET and MATLAB MAT recordings.
- **EEG Research Library:** MNE-Python and PhysioNet learning resources plus an evidence-first Research Copilot.
- **Medical Vault:** owner-scoped EEG file metadata and download/delete APIs. Uploads remain disabled in the hosted free deployment until durable private object storage and recovery controls are configured.
- **Accounts:** email/password registration and login, HTTP-only server-side sessions, CSRF protection, Patient/Researcher workspace selection.
- **Lab Management:** researcher organisations, membership roles and basic audit events. Lab datasets are not shared between members.

## EEG analysis

API endpoint: `POST /api/v1/eeg/analyze`.

Supported formats:
- CSV — wide table, one numeric channel per column, sampling rate supplied in the request.
  Precomputed feature summaries (for example, `delta_power`, `spectral_entropy` and Hjorth metrics) are not waveform inputs and are rejected by the signal analyzer.
- EDF/EDF+ — sampling rate and channel metadata read from the recording.
- BrainVision ZIP — one flat `.vhdr/.eeg/.vmrk` triplet.
- BDF, FIF/FIF.GZ, embedded-data SET and MATLAB MAT — parsed through MNE or format-specific readers.

The processor returns channel statistics, waveform previews, signal-quality heuristics and estimates of Delta, Theta, Alpha, Beta and Gamma band power using Welch PSD. Optional filters are applied only when requested. The result viewer provides playback, rewind, adjustable speed, automatic channel cycling with manual channel selection, and 1×–16× zoom controls. Inputs are processed temporarily and are not saved to the Vault by this endpoint.

Current default request size is 20 MB. Limits and sampling/channel requirements are enforced by the backend. A file passing the upload limit does not guarantee that a memory-intensive analysis will succeed on a free hosting plan.

## Research Copilot

The Copilot accepts only EEG CSV and EDF/EDF+ sources stored in the signed-in user's private Vault. It checks file ownership, extracts bounded technical evidence and optionally calls an operator-configured Ollama model. Without Ollama, it returns structured evidence without inventing an AI answer. Model citations are checked against selected source IDs.

The frontend uses the same-origin `/api/v1` route and session cookie as the rest of the application. Do not configure a cross-origin browser API URL for the deployed Vercel frontend.

## Vault and accepted formats

The Vault accepts only EEG formats: CSV, EDF, BDF, FIF/FIF.GZ, SET, MAT and a BrainVision ZIP bundle. Standalone BrainVision component files are not accepted. MRI, DICOM, NIfTI, PDF and image files are not valid Vault inputs.

Hosted persistent uploads are deliberately disabled (`ENABLE_UPLOADS=false`). To enable them in a controlled environment, configure an S3-compatible private bucket, secure credentials, backups, retention/consent controls and a security review first.

## Authentication and abuse controls

Passwords are hashed; sessions are stored server-side and cookies are HTTP-only. Cookie-authenticated writes require CSRF validation. Failed sign-in attempts are throttled per normalized account identifier (five failures per 15-minute window) by an in-process limiter. This is a best-effort single-process safeguard, not a distributed WAF; production deployments should also enforce edge-level rate limits and monitoring.

## Deployment

- Frontend: Next.js App Router on Vercel.
- Backend: FastAPI on Render.
- Database: PostgreSQL.
- GitHub Actions validates frontend typechecking/build and backend dependency audit, unit tests, Docker build and health smoke test.
- The encrypted PostgreSQL backup workflow supports a 7-day encrypted GitHub Actions artifact fallback using only the database URL and encryption passphrase secrets, or private S3-compatible object storage such as Cloudflare R2 for longer retention. It verifies the downloaded ciphertext and restores it into disposable PostgreSQL; a green production smoke test is not evidence of a database backup.
- Database expiry, encrypted backup setup, and restore-test instructions: [PostgreSQL recovery runbook](docs/POSTGRES_BACKUP_RECOVERY.md).

The repository feature branch must pass CI and be reviewed before merging to `main`. A successful CI build does not prove that the connected Production deployment, database, cookies or external services are healthy. Verify the live site and API after release.

## Local development

```bash
cd frontend
npm ci
npm run dev
```

For the backend:

```bash
cd backend
python -m pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
```

Set `DATABASE_URL`, a secure `JWT_SECRET`, frontend origin/CORS values and other environment-specific settings before testing authentication. The backend defaults to development-safe feature flags; set `ENABLE_EEG_ANALYSIS=true` to enable temporary EEG analysis.

## Scientific and privacy boundaries

NEUROWEAVE is a research prototype, not a clinical device. Outputs are technical estimates and simple quality heuristics; they are not diagnoses, seizure predictions or treatment recommendations. Use synthetic or appropriately de-identified recordings only. Never upload identifiable patient records to the public preview deployment.
