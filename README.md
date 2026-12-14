# NEUROWEAVE — Research Workspace Prototype

A student-led, educational neuroscience research platform focused on organizing EEG, MRI, blood-report and longitudinal health-record workflows for two distinct user journeys: Patient / Individual and Lab / Researcher.

## Dual-workspace direction
- Open the [Workspace Hub](https://neuroweave-rebuild.vercel.app/workspaces) to explore the two user journeys.
- Read the [Dual-Workspace Architecture](docs/DUAL_WORKSPACE_ARCHITECTURE.md) for roles, tenant boundaries, provenance, safety gates and delivery milestones.\n- Read the [Platform Reliability Roadmap](docs/PLATFORM_RELIABILITY_ROADMAP.md) for the current authentication entry flow, upload/storage constraints, OAuth prerequisites and AI/ML/NLP research plan.
- The workspace hub is a navigation/product prototype. It does not itself create patient/lab roles or grant access. Backend authorization must enforce all permissions.
- The Vercel production demo remains restricted to synthetic or properly de-identified data. Do not upload identifiable medical records.

## Patient personal-record dashboard

The `/patient` route provides a signed-in user's own Vault metadata overview: file count, total stored file size, recent file names, extension-based categories and the date each file was added to the Vault. It does not infer the date of the medical event, parse clinical meaning or create a medical timeline. It uses the existing owner-only `GET /api/v1/uploads` endpoint. In the hosted free deployment, uploads remain disabled and analysis inputs are processed temporarily; the dashboard displays an explicit storage-disabled status.

## Workspace accounts and lab management

The backend now supports two self-selected account types:
- `patient`: Patient / Individual account; it cannot create or join a research lab.
- `researcher`: can create lab organizations and can be added to other research teams.

The Account page allows an existing account to switch type while it has no lab memberships. Once it joins a lab, the account type is locked until it leaves all lab workspaces. Non-owner members can leave a lab from the Lab Management page; owners must transfer ownership first (ownership transfer is not implemented yet).

Lab management API:
- `GET /api/v1/workspaces/me` — current account type and joined organizations.
- `POST /api/v1/organizations` — create a lab; researcher accounts only.
- `GET /api/v1/organizations/{id}/members` — view the member roster; membership required.
- `POST /api/v1/organizations/{id}/members` — owner/admin adds an already registered Researcher account with a role.
- `DELETE /api/v1/organizations/{id}/members/{user_id}` — owner/admin removes a member; the owner cannot be removed.
- `POST /api/v1/organizations/{id}/leave` — a non-owner leaves a lab; the owner must transfer ownership first.
- `GET /api/v1/organizations/{id}/audit` — owner/admin reads the latest organization-management events.

Roles are `owner`, `admin`, `researcher`, `technician` and `reviewer`. Only the owner can appoint or remove admins. The prototype does not send invitations; people must register first. All organization reads and writes check membership in the backend, and non-members receive a not-found response.

The workspace membership foundation does **not** yet share files or datasets across lab members. Existing Vault assets remain owner-scoped; EEG/MRI/Blood processing remains authenticated and temporary. Organization audit records currently cover lab creation and membership additions/removals, not every patient-file access.

The migration `8c4f2d9a1b70` adds account type, organizations, memberships and audit events. Local deployments must run `alembic upgrade head`; the backend Docker startup command runs migrations before starting the API. Keep using synthetic or properly de-identified data only.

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

For GitHub Pages builds, the workflow injects the current public API base URL directly at build time: https://neuroweave-api-vive.onrender.com/api/v1. No Actions variable setup is required for this configured deployment. If the Render API hostname changes, update NEXT_PUBLIC_API_URL in `.github/workflows/deploy-pages.yml` and push the change. The EEG health indicator checks /health and reports whether the API and analysis feature are available. The backend must allow the Pages origin in CORS_ORIGINS. For cross-site cookies, configure SESSION_COOKIE_SAMESITE=none and SESSION_COOKIE_SECURE=true, and serve the API over HTTPS.

Example CSV headers: sample,time_s,Fp1,Fp2.

A deterministic synthetic test file is included at [neuroweave_synthetic_eeg.csv](neuroweave_synthetic_eeg.csv). It contains 1,024 simulated samples at 256 Hz across three synthetic channels with values in microvolts. Use it only to test the pipeline; it is not real EEG or clinical data.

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

## Research Copilot and Proof Threads

Endpoint: POST /api/v1/research/ask. The request can specify a question, up to 10 file IDs from the signed-in Researcher account's private vault, an optional CSV sampling rate, and an explicit per-request `allow_ai_processing` consent flag. The API enforces file ownership; another user's asset IDs are rejected. With consent left false (the default), the API retrieves structured evidence and conflict flags but does not call any language model.

The copilot builds bounded, structured evidence from private PDF lab reports, EEG CSV/EDF and MRI NIfTI/DICOM sources. Before any model request, it replaces internal database file IDs with per-request aliases (for example, S1) and sends only the question plus de-identified structured evidence summaries. Original EEG/MRI/PDF bytes, patient names, filenames, DICOM headers and raw PDF text are not sent to the language model.

When AI processing is explicitly allowed, the backend prefers the configured OpenAI-compatible endpoint when both `AI_API_BASE_URL` and `AI_API_KEY` are present; it uses `AI_MODEL`. The API key remains server-side. Otherwise, an optional operator-configured Ollama service can be used through `OLLAMA_BASE_URL`, `OLLAMA_MODEL` and `OLLAMA_TIMEOUT_SECONDS`. These endpoints are never accepted from browser requests. Review the configured provider's privacy, processing and retention terms before enabling AI; a configured endpoint may be hosted by a third party.

The model must return structured claim objects. The backend validates every claim's source locator against the exact evidence from this request: PDF marker and page, EEG channel and measurable feature, or MRI technical metadata field. Claims with missing or invalid locators are omitted. Clicking a Proof Thread opens the matching evidence item in the result panel. The interface also displays deterministic blood-report mismatches and a “What NEUROWEAVE Cannot Determine” section.

The support label `reference_validated` means only that a source locator exists in the supplied evidence. It does not prove that the cited source entails the wording, that extraction is error-free, or that a statement is medically correct. Conflict flags request human review; they do not choose which report is correct. MRI references are technical metadata only and are not radiology interpretations.

The copilot is for educational research support only. It must not diagnose, predict seizures, recommend treatment or replace qualified clinical interpretation. Use synthetic or properly de-identified material in public demonstrations.

## Important boundary
This is an educational research prototype, not a production medical-record system or a clinically validated device. The module overview now points to each dedicated analyzer, removing the disconnected local-only file queue. The EEG, MRI and Blood analyzers transmit one selected file to authenticated endpoints for temporary processing; they do not save those files. Persistent Vault uploads are a separate owner-scoped workflow. Do not select real patient documents for public demonstrations. Never use this prototype to diagnose, predict seizures, or recommend treatment.

## FREE prototype deployment on Render

The root `render.yaml` is intentionally FREE-only and provisions exactly two resources in Singapore:
- `neuroweave-api`: FastAPI backend built from `backend/Dockerfile`, using Render's Free web-service compute plan.
- `neuroweave-db`: Free PostgreSQL database, connected through the Blueprint's `DATABASE_URL` reference.

The frontend remains on the Vercel site: https://neuroweave-rebuild.vercel.app. The legacy GitHub Pages address redirects to the Vercel frontend. No Render frontend service, paid compute, persistent disk, worker, or paid database is defined. The backend allows the GitHub Pages origin and uses secure cross-site cookies (`SameSite=None; Secure`). The Pages workflow embeds the deployed public API URL (`https://neuroweave-api-vive.onrender.com/api/v1`) during the static build, so no repository Actions variable is needed. If the API hostname changes, update `.github/workflows/deploy-pages.yml` and push the change.

The Blueprint enables temporary EEG processing (`ENABLE_EEG_ANALYSIS=true`) and temporary MRI/PDF inspection (`ENABLE_RESEARCH_INSPECTION=true`). Persistent Vault uploads and OCR remain disabled (`ENABLE_UPLOADS=false`, `ENABLE_OCR=false`). Uploaded analysis files are processed temporarily; this free configuration has no persistent file storage.

**Free-tier limitations:** Free web services spin down after 15 minutes without inbound traffic and can take about a minute to wake. Render provides 750 free instance hours per workspace per month, shared across free services. Free PostgreSQL is limited to 1 GB, has no backups, and expires 30 days after creation. The backend has only 512 MB RAM, so larger EEG/MRI files or memory-intensive analysis may fail; the configured upload limit is not a guarantee that every accepted-size file will fit in memory. Cross-site cookie behavior can also depend on browser privacy settings. This setup is for short-lived synthetic/de-identified prototype testing only, not production or identifiable patient records. Review the current Render free-tier limits before applying the Blueprint.

To deploy, connect the repository to Render, create a Blueprint from the root `render.yaml`, inspect the plan to confirm both resources show **Free / $0**, and only then choose Apply. Do not approve any plan that shows a paid resource.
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

The committed `render.yaml` is a FREE-only prototype profile: one Docker-based FastAPI web service on the Free compute plan and one Free PostgreSQL database. The existing frontend remains hosted on GitHub Pages. No paid service, persistent disk, or permanent Vault storage is configured.

Expected Render resource compute/database cost: **US$0** while both resources remain on their Free plans and within included usage. Free Postgres expires after 30 days and has no backups; the backend can sleep after 15 minutes idle and has 512 MB RAM. Workspace usage limits and any optional paid add-ons or upgrades are separate. Do not approve an infrastructure plan that includes a paid resource.

The API processes EEG/MRI/Blood files temporarily and does not retain them. Vault uploads and OCR are disabled in this free profile. Use only synthetic or de-identified test data; this is not a production medical-record system.


## Role-aware AI Assistant and saved chat history

The `/assistant` workspace provides a shared chat interface with server-selected instructions based on the authenticated account type:
- Patient / Individual accounts receive general neurological and health-literacy explanations, help preparing clinician questions, and clear medical-safety boundaries. It does not diagnose, predict seizures, prescribe or change medicines, or interpret private files as a clinical conclusion.
- Lab / Researcher accounts receive support for reproducible methods, EEG/MRI workflows, data quality, statistics, model evaluation and research software. It does not generate patient-specific clinical decisions.
- The backend determines the role from the signed-in user record; the browser cannot choose a more privileged role in the chat request.
- `GET /api/v1/assistant/history` returns only the current user's messages. `POST /api/v1/assistant/chat` stores user and assistant/system messages. `DELETE /api/v1/assistant/history` clears only the current user's history and requires CSRF verification.
- Chat history is stored in the `assistant_chat_messages` PostgreSQL table. Alembic revision `9bd7a4c1e2f0` is applied automatically by the backend Docker startup command.

AI generation remains disabled until the backend operator configures either an OpenAI-compatible chat endpoint (`AI_API_BASE_URL`, `AI_API_KEY`, `AI_MODEL`) or a trusted private Ollama service (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`). The browser never supplies a model URL or provider secret. When no model is configured or the provider is unavailable, the API saves the message and returns an explicit status instead of pretending an AI answer was generated.

## Current hosting layout

- Frontend: Vercel production at [neuroweave-rebuild.vercel.app](https://neuroweave-rebuild.vercel.app).
- Backend: FastAPI on the existing Render service at `https://neuroweave-api-vive.onrender.com`.
- The Vercel frontend uses same-origin `/api/v1` requests. Dedicated Route Handlers proxy authentication and ordinary API requests to Render, forward the HTTP-only session cookie, and mark API responses `private, no-store`. Larger multipart endpoints (EEG, MRI, Blood and Vault uploads) use narrowly scoped Next.js rewrites directly to Render so file bodies do not pass through a Vercel Function. The API origin defaults are in source so an empty environment does not produce a false "backend not configured" state.
- The previous GitHub Pages URL is now a redirect to the Vercel production site; it is not the application hosting target.

The Render Blueprint is deliberately free-tier and prototype-only. It provisions a free PostgreSQL database, disables durable Vault uploads (`ENABLE_UPLOADS=false`) and does not provide production backups or a persistent private file store. Render's free PostgreSQL plan can expire; do not treat it as long-term storage. Confirm that the Render service has completed its latest deployment and that `DATABASE_URL` is healthy before relying on stored accounts or chat history. Do not enable private medical-file uploads without durable encrypted storage, backup/restore testing, access auditing, retention controls and a privacy/security review.

## First-visit onboarding and social sign-in

- The public landing page keeps the animated neural visual and presents a sign-in / create-account welcome dialog to visitors without an authenticated session.
- Email registration creates the user first; the first successful registration opens `/onboarding` so the user can choose Patient / Individual or Lab / Researcher. Returning users are routed to the workspace already saved on their account.
- Google, GitHub and LinkedIn OAuth are supported through backend authorization-code flows. Provider buttons are shown as enabled only when the matching client ID and secret are configured on the backend.
- Add the provider credentials to the Render service environment, not to the repository or browser build. Register these exact callback URLs with the corresponding OAuth applications:
  - Google: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback`
  - GitHub: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/github/callback`
  - LinkedIn: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/linkedin/callback`
- Set `PUBLIC_APP_ORIGIN=https://neuroweave-rebuild.vercel.app` and all relevant `*_CLIENT_ID` / `*_CLIENT_SECRET` values. The OAuth account migration is `4b1a8f0c2d77`; the Docker startup command applies Alembic migrations before the API starts.
- OAuth provider identity and verified email are stored in the `oauth_accounts` table. Access and refresh tokens are not stored. New OAuth users are sent to the same workspace-choice onboarding as email registrants.
- The OAuth buttons remain disabled until credentials exist. A deployment cannot complete a provider login merely by showing a logo; each provider application and callback URL must be configured by its owner.
