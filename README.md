# NEUROWEAVE — Research Workspace Prototype

A student-led, educational neuroscience research workspace focused on organizing EEG, MRI, blood-report and longitudinal health-record workflows.

## Current prototype (UI milestone 0.2)
- Responsive research dashboard with working route-aware navigation.
- EEG workspace with a clearly labelled illustrative multi-channel waveform.
- MRI workspace with a sample slice-navigation control (not a real scan viewer).
- Blood analytics workspace with fictional sample values and explicit range caveats.
- Medical vault with browser-local file selection and metadata preview only.
- Research library links for MNE-Python, OHIF, Orthanc and PhysioNet.
- Model/tool registry and project team page.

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
