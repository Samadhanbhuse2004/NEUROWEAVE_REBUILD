# NEUROWEAVE — Research Workspace Prototype

A student-led, educational neuroscience research workspace focused on organizing EEG, MRI, blood-report and longitudinal health-record workflows.

## Current prototype (UI milestone 0.2)
- Responsive research dashboard with working route-aware navigation.
- EEG workspace with an illustrative waveform and authenticated CSV, EDF/EDF+ and BrainVision ZIP band-power analysis API.
- MRI workspace with authenticated NIfTI/DICOM metadata inspection and temporary axial, coronal and sagittal central-slice previews.
- Blood analytics workspace with authenticated PDF text extraction, unit/reference interval capture and source-page provenance.
- Medical Vault with authenticated private uploads, owner-only file listing/download/delete and path-boundary checks.
- Research library links for MNE-Python, OHIF, Orthanc and PhysioNet.
- Model/tool registry and project team page.

## EEG CSV research analysis

The backend accepts wide-format CSV files containing one numeric column per EEG channel. Common sample/time columns such as sample and time_s are ignored. The processor calculates basic signal statistics plus Delta, Theta, Alpha, Beta and Gamma band-power estimates using Welch PSD (Hann window, 50% overlap).

Endpoint: POST /api/v1/eeg/analyze. It requires a signed-in account and multipart fields:
- file: a .csv file
- sample_rate_hz: the recording sampling rate in Hz

Limits: 20 MB by default, 64–100,000 samples and 1–32 numeric channels. Missing, non-numeric and non-finite channel values are rejected. The CSV is processed for the request and is not written to the NEUROWEAVE file store or database.

For controlled local testing, set ENABLE_EEG_ANALYSIS=true in backend/.env to enable temporary EEG analysis. This is separate from ENABLE_UPLOADS, which controls private Vault uploads and other file-ingestion endpoints. Set ENABLE_RESEARCH_INSPECTION=true for temporary MRI and blood-PDF inspection; this does not enable the private Vault. Configure the database and run the backend. Build the frontend with NEXT_PUBLIC_API_URL set to the API base URL ending in /api/v1; add the exact frontend origin to backend CORS_ORIGINS. The API CORS policy allows GET, POST and DELETE so the Medical Vault can perform its owner-only delete operation. Sign in from the Account page before analysis. Use only de-identified or synthetic research data.

For GitHub Pages builds, first deploy the FastAPI backend and database separately. Set ENABLE_EEG_ANALYSIS=true on the backend, then define the repository Actions variable NEXT_PUBLIC_API_URL under Settings → Secrets and variables → Actions → Variables. Its value must be the public HTTPS API base URL ending in /api/v1 (for example, https://your-api-host.example/api/v1). The Pages workflow injects this public API base URL at build time; without it, EEG analysis cannot connect. The EEG health indicator checks /health and reports whether the API and analysis feature are available. It is a URL, not a secret. The backend must separately allow the Pages origin in CORS_ORIGINS. For cross-site cookies, configure SESSION_COOKIE_SAMESITE=none and SESSION_COOKIE_SECURE=true, and serve the API over HTTPS.

Example CSV headers: sample,time_s,Fp1,Fp2.

Band powers are estimates in the units supplied by the CSV. They depend on montage, reference, units, filtering, artifacts and recording conditions. They are not validated clinical measurements and do not diagnose conditions or predict seizures.

## EEG EDF/EDF+ research analysis

The same authenticated endpoint accepts EDF and EDF+ recordings (.edf) in addition to CSV. For EDF/EDF+, the backend uses MNE-Python to read the recording header, detect EEG channel types, obtain the sampling rate and process EDF+ annotations. It analyzes EEG channels only; annotation count is returned but annotation text is not exposed.

Endpoint: POST /api/v1/eeg/analyze with multipart field file. Do not send sample_rate_hz for EDF; the recording header supplies it. CSV still requires sample_rate_hz.

EDF limits: 20 MB by default, 32 EEG channels, at least 64 samples and a capped total in-memory sample budget. Recordings exceeding the budget are rejected before signal data is loaded. The uploaded EDF is written to a temporary server directory for MNE parsing and removed after analysis; it is not saved to the research vault or database.

MNE returns EEG data in SI volts; EDF channel statistics are therefore in V and band-power estimates in V^2. CSV channel values retain their source units. The API does not infer missing electrode references, correct artifacts or diagnose neurological conditions.

## EEG BrainVision research analysis

The authenticated endpoint POST /api/v1/eeg/analyze also accepts a ZIP bundle containing exactly one flat BrainVision component triplet: one .vhdr header, one .eeg data file and one .vmrk marker file. The header's DataFile and MarkerFile references must match the archive component names. Nested paths, symbolic links, missing components and unsafe header paths are rejected. Upload one acquisition/run per ZIP; do not combine multiple recordings.

MNE-Python reads the BrainVision metadata and signal samples. Sampling rate is taken from the header; no sample_rate_hz field is sent. Only detected EEG channels are analysed, with the same 32-channel, 64-sample, 2–4096 Hz and in-memory sample limits as EDF. Marker/annotation count is returned but marker text is not exposed. ZIP components are written only to a temporary server directory and removed after analysis.

## MRI NIfTI and DICOM research inspection

Endpoint: POST /api/v1/mri/inspect with multipart field file. Accepted inputs are one NIfTI volume (.nii or .nii.gz), one single-image DICOM file (.dcm), or a ZIP containing exactly one MR DICOM series.

The API returns technical metadata, voxel dimensions, voxel spacing and three orthogonal central-slice PNG previews (axial, coronal and sagittal). It does not return patient names, patient IDs or free-text DICOM fields. DICOM ZIP members are read without extracting file paths to disk. Multiple SeriesInstanceUID values are rejected to prevent accidentally mixing scans.

Limits: 20 MB upload size, 512 DICOM files per ZIP, 128 MB total uncompressed ZIP entries, and 20 million voxels. Only 3D structural NIfTI volumes and MR modality DICOM are supported. Compressed DICOM transfer syntaxes may require additional pixel-data codecs; unsupported encodings are rejected with an error rather than silently misread.

Source files are processed temporarily; they are not saved to the NEUROWEAVE vault or database. The three previews are intensity-normalized slices for technical inspection, not a full multi-planar reconstruction workstation, radiology viewer or diagnosis.

## Blood laboratory PDF extraction

Endpoint: POST /api/v1/blood/extract with multipart fields file and optional use_ocr. Accepts PDF reports up to 20 MB and 50 pages. By default, pypdf 7.3.1 extracts selectable text only. Optional scanned-page OCR is disabled by default and requires ENABLE_OCR=true plus the Tesseract system binary on the backend host; Python packages pypdfium2 and pytesseract are installed through requirements.txt. OCR is restricted to pages with no selectable text, a maximum of 20 pages, a 4-million-pixel render cap per page and a 12-second per-page timeout. Pages that contain any selectable text are not OCRed even if they also contain scanned tables or images.

Supported marker names are mapped through a deterministic allowlist. A result row is returned only when its marker and numeric value can be confidently parsed. The output preserves the source-reported name/value, unit if present, reference interval if present, explicit HIGH/LOW flags when included, and the 1-based source page. Missing units and reference ranges remain null; values are never assigned fabricated intervals or automatically classified as abnormal.

Image-only/scanned PDFs return zero results unless the operator has explicitly enabled OCR and the user opts in. OCR lines are filtered using conservative line/numeric confidence thresholds; confidence is not an accuracy guarantee. OCR-derived and text-derived values both require manual comparison with the original report before reuse. Original PDF bytes are processed temporarily and not persisted. No patient identifiers or raw PDF text are returned.

## Private Medical Vault API

The backend provides authenticated private file management:
- POST /api/v1/uploads — stream a bounded file to the private server directory and store metadata/hash in the database.
- GET /api/v1/uploads — list only the signed-in user's files.
- GET /api/v1/uploads/{asset_id}/download — owner-only attachment download with no-store and nosniff headers.
- DELETE /api/v1/uploads/{asset_id} — owner-only deletion with CSRF verification for cookie sessions.

Stored files use UUID-based server filenames, are never served from the frontend static directory, and are path-checked against PRIVATE_UPLOAD_DIR on download/delete. The API rejects cross-user asset access as 404. Delete temporarily quarantines the file while the database row is removed. Uploads remain disabled by default; set ENABLE_UPLOADS=true only in a controlled backend environment.

The vault is not production-ready for identifiable medical records: object-store encryption, backups, retention/consent controls, append-only access auditing, malware scanning, rate limiting and a privacy/security review remain required.

## Research Copilot (optional local LLM)

Endpoint: POST /api/v1/research/ask. The request can specify a question, up to 10 file IDs from the signed-in user's private vault, and a sampling rate when selected EEG CSVs need analysis. The API enforces file ownership; another user's asset IDs are rejected.

The copilot builds bounded, structured evidence from private PDF lab reports, EEG CSV/EDF and MRI NIfTI/DICOM sources. It does not send original files, patient names, DICOM headers, raw PDF text or filenames to the language model. The local model receives only structured summaries. PDF lab evidence retains source page numbers; EEG/MRI evidence retains file references. Citation syntax is checked against the evidence set and returned as valid/missing/invalid; citation checking does not prove that a model's reasoning is correct.

LLM generation is disabled by default. To enable a trusted Ollama service, set OLLAMA_BASE_URL, OLLAMA_MODEL and OLLAMA_TIMEOUT_SECONDS in the backend environment. Keep this endpoint private to the backend network; never accept a model URL from a browser request. If the service is not configured or unavailable, the API returns evidence and a clear status without fabricating an AI answer.

The copilot is for educational research support only. It must not be used to diagnose, predict seizures, recommend treatment or replace qualified clinical interpretation. The current backend extracts structured summaries; it does not run semantic embeddings, vector search or cross-session longitudinal reasoning.

## Important boundary
This is an educational research prototype, not a production medical-record system or a clinically validated device. The module overview now points to each dedicated analyzer, removing the disconnected local-only file queue. The EEG, MRI and Blood analyzers transmit one selected file to authenticated endpoints for temporary processing; they do not save those files. Persistent Vault uploads are a separate owner-scoped workflow. Do not select real patient documents for public demonstrations. Never use this prototype to diagnose, predict seizures, or recommend treatment.

## Full-stack prototype deployment on Render

The root `render.yaml` defines two HTTPS web services and one PostgreSQL database in Singapore:
- `neuroweave-web`: Next.js frontend (server-hosted, not the GitHub Pages static export).
- `neuroweave-api`: FastAPI backend built from `backend/Dockerfile`; startup applies Alembic migrations before Uvicorn starts.
- `neuroweave-db`: PostgreSQL database referenced through Render Blueprint environment variables.

The browser calls the same-origin path `/api/v1`. The Next.js server proxies that path to the FastAPI service using the server-only `INTERNAL_API_URL` variable; the browser never sends session cookies directly to a separate `onrender.com` host. This is important because `onrender.com` is a public-suffix hosting domain, so two service subdomains are not a safe basis for shared `SameSite=Lax` cookies. The API allows the exact frontend origin (`https://neuroweave-web.onrender.com`) in `CORS_ORIGINS`; the proxy forwards the request origin and session cookie to the API. The backend's host-only `SameSite=Lax; Secure` session cookie is received by the browser from the frontend origin.

The Blueprint enables temporary EEG processing (`ENABLE_EEG_ANALYSIS=true`) and temporary MRI/PDF inspection (`ENABLE_RESEARCH_INSPECTION=true`). It deliberately keeps persistent Vault uploads and OCR disabled (`ENABLE_UPLOADS=false`, `ENABLE_OCR=false`). Do not enable Vault storage until durable private storage, encryption, backups, retention/consent controls and access auditing are configured.

**Free-plan limitations:** Render free web services can spin down when idle, and free PostgreSQL databases expire after 30 days and do not include backups. This Blueprint is for synthetic/de-identified prototype testing only, not production or real patient records. Upgrade the database and compute plan and configure durable encrypted storage before long-term account or Vault use. Review Render's current limits before deployment.

To deploy, connect the repository in Render, create a Blueprint from the root `render.yaml`, and review the resources and pricing shown by Render before confirming. The GitHub Pages URL remains a static preview; use the Render-hosted frontend for connected account/API workflows after deployment succeeds.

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
- MNE-Python 1.13.2 + SciPy for EDF/EDF+ ingestion and Welch PSD research summaries
- NiBabel 5.5.0 + pydicom 3.0.2 for NIfTI and DICOM metadata/slice-preview inspection
- pypdf 7.3.1 for searchable PDF lab-result extraction with source-page tracking
- Optional operator-configured Ollama local model for evidence-grounded research Q&A
- Planned: PostgreSQL-backed records, private object storage, Ollama and DICOMweb/OHIF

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
5. Add validated EEG preprocessing pipelines (reference selection, filtering, artifact review and reproducible experiment records) across CSV, EDF and BrainVision.
6. Extend MRI preview into a validated multi-planar viewer with image registration and dedicated DICOMweb/OHIF integration.
7. Expand the optional scanned-report OCR workflow with additional real-world document fixtures and image-quality validation; maintain OCR confidence reporting and mandatory human verification.
8. Add a local AI service through Ollama with explicit model/version and safety boundaries.
9. Add deployment hardening, backups and accessibility.

The GitHub Pages workflow builds and publishes the static export from frontend/. The FastAPI backend must be deployed separately; configure the NEXT_PUBLIC_API_URL repository variable and backend CORS/session settings to connect the two.


## Render deployment profile and cost

The committed `render.yaml` defines a same-site Next.js web frontend and FastAPI Docker API, plus managed PostgreSQL. The API uses the 1 CPU / 2 GB compute plan and a 10 GB persistent disk mounted at `/var/data`; the Vault upload directory is configured beneath that mount. The database uses the 0.1 CPU / 256 MB paid PostgreSQL plan. The frontend remains on the free web-service plan.

Using Render's published list prices at the time this configuration was prepared, the baseline is approximately **US$33.50/month** before tax and usage-based charges: US$25 for the API, US$6 for PostgreSQL and US$2.50 for the 10 GB service disk; the frontend plan is free. Review the final Render Blueprint plan and billing details before approval. The free API/database configuration was intentionally replaced because free web services have ephemeral filesystems and free PostgreSQL expires after 30 days.

The hosted app routes `/api/v1/*` through the Next.js server to FastAPI so browser requests and session cookies remain on the frontend origin. `INTERNAL_API_URL` is server-only; `NEXT_PUBLIC_API_URL` is the relative path `/api/v1`. CORS remains restricted to the exact frontend origin. The Vault stores files on the attached persistent disk, not the container's ephemeral filesystem. Keep using de-identified test/research records only; this prototype is not approved for identifiable patient data.
