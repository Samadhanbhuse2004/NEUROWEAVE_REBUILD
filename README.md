# NEUROWEAVE — Research Workspace Prototype

A student-led, educational neuroscience research workspace focused on organizing EEG, MRI, blood-report and longitudinal health-record workflows.

## Current prototype (UI milestone 0.2)
- Responsive research dashboard with working route-aware navigation.
- EEG workspace with an illustrative waveform and authenticated CSV band-power analysis API.
- MRI workspace with a sample slice-navigation control (not a real scan viewer).
- Blood analytics workspace with fictional sample values and explicit range caveats.
- Medical vault with browser-local file selection and metadata preview only.
- Research library links for MNE-Python, OHIF, Orthanc and PhysioNet.
- Model/tool registry and project team page.

## EEG CSV research analysis

The backend accepts wide-format CSV files containing one numeric column per EEG channel. Common sample/time columns such as sample and time_s are ignored. The processor calculates basic signal statistics plus Delta, Theta, Alpha, Beta and Gamma band-power estimates using Welch PSD (Hann window, 50% overlap).

Endpoint: POST /api/v1/eeg/analyze. It requires a signed-in account and multipart fields:
- file: a .csv file
- sample_rate_hz: the recording sampling rate in Hz

Limits: 20 MB by default, 64–100,000 samples and 1–32 numeric channels. Missing, non-numeric and non-finite channel values are rejected. The CSV is processed for the request and is not written to the NEUROWEAVE file store or database.

For controlled local testing, set ENABLE_UPLOADS=true in backend/.env, configure the database and run the backend. Build the frontend with NEXT_PUBLIC_API_URL set to the API base URL ending in /api/v1; add the exact frontend origin to backend CORS_ORIGINS. Sign in from the Account page before analysis. Use only de-identified or synthetic research data.

Example CSV headers: sample,time_s,Fp1,Fp2.

Band powers are estimates in the units supplied by the CSV. They depend on montage, reference, units, filtering, artifacts and recording conditions. They are not validated clinical measurements and do not diagnose conditions or predict seizures.

## Important boundary
This is a local educational prototype, not a production medical-record system or a clinically validated device. The file picker only previews selected file names and sizes in the browser. It does not upload, persist or analyze patient files. Do not select real patient documents for public demonstrations. Never use this prototype to diagnose, predict seizures, or recommend treatment.

## Run locally
```bash
cd frontend
npm ci
npm run dev
```
Open http://localhost:3000.

## Technology
- Next.js App Router, React, TypeScript and Tailwind CSS
- FastAPI backend with registration, Argon2id password hashing and revocable server-side sessions
- Planned: PostgreSQL-backed records, private object storage, Ollama, MNE-Python and DICOMweb/OHIF

## Authentication prototype
The backend provides `POST /api/v1/auth/register`, `POST /api/v1/auth/login`,
`GET /api/v1/auth/me`, `GET /api/v1/auth/csrf` and `POST /api/v1/auth/logout`.
From `backend/`, run `alembic upgrade head` before starting the API. Login sets an HTTP-only
session cookie; logout revokes the server-side session. Cookie-authenticated
state-changing requests require the CSRF token returned at login or by
`/auth/csrf`. Passwords must be at least 12 characters.

The static frontend's Account page talks to the API configured by
`NEXT_PUBLIC_API_URL` (for example `http://localhost:8000/api/v1`). Configure
the backend's `CORS_ORIGINS` with the exact frontend origin. For a frontend and
API hosted on different sites, use `SESSION_COOKIE_SAMESITE=none` and
`SESSION_COOKIE_SECURE=true`; production requires secure cookies and a strong
`JWT_SECRET`. Keep all secrets server-side.

This is an authentication foundation, not a production medical-record system:
the synthetic workspace UI remains publicly viewable, real record APIs must
enforce user ownership on every request, and the prototype has no rate limiting,
account recovery, MFA, audit trail or operational security review. Do not use
real patient data.

## Next engineering milestones
1. Add record ownership checks and append-only audit logging to all record operations.
2. Add PostgreSQL data models for patients, records, file metadata and review status.
3. Harden authentication with rate limiting, account recovery, MFA and a privacy review.
4. Add authenticated private file storage; never expose uploads through a public static site.
5. Add validated EEG ingestion and signal processing with MNE-Python.
6. Add DICOM/NIfTI viewing through a dedicated imaging pipeline.
7. Add report extraction with source-page references and human confirmation.
8. Add a local AI service through Ollama with explicit model/version and safety boundaries.
9. Add deployment hardening, backups and accessibility.

The public GitHub Pages website is separate from this Next.js workspace. The Pages workflow publishes only the repository-root static website.
