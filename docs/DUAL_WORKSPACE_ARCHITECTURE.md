# NEUROWEAVE Dual-Workspace Architecture

## Product boundary

NEUROWEAVE is a student-built research prototype with two account journeys and an **EEG-only active product scope**. MRI and Blood-report screens redirect to the EEG workspace; the MRI and Blood API routes have been removed from the active FastAPI router and the Research Copilot no longer parses those modalities.

The two user journeys share authentication and technical foundations but do not share private files by default.

## User journeys

### Patient / Individual

The Patient workspace presents owner-scoped Vault metadata and supports temporary EEG analysis for completed Patient accounts. Persistent hosted Vault uploads remain disabled. Temporary analysis does not store source recordings and does not interpret records or make diagnostic claims.

### Lab / Researcher

Completed Patient and Researcher accounts can run temporary EEG analysis on CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF/FIF.GZ, embedded-data SET and MATLAB MAT files after the data-use acknowledgement.

Researcher accounts can also:
- Use the EEG Research Library and evidence-first Copilot.
- Create research organizations, add registered Researcher accounts, manage supported roles and review basic membership audit events.

Lab membership does not grant access to another member's private Vault files or analysis sources. Dataset sharing and cohort-level permissions are not implemented.

## Service architecture

- **Frontend:** Next.js App Router, React and TypeScript on the Vercel deployment target.
- **API:** FastAPI on the Render deployment target, versioned under `/api/v1`.
- **Database:** PostgreSQL for accounts, sessions, Vault metadata and workspace records.
- **Private file storage:** an S3-compatible private object-store adapter exists, but hosted uploads remain disabled until it is fully provisioned and recovery controls are verified.
- **EEG processing:** format-specific readers and signal-processing services run server-side. Analysis uploads are temporary and are not persisted by the EEG analyze endpoint.

## Active API surface

- `GET /api/v1/health` — API/database and feature-flag health.
- `POST /api/v1/eeg/analyze` — authenticated temporary EEG analysis.
- `POST /api/v1/uploads`, `GET /api/v1/uploads`, download and delete routes — owner-scoped Vault operations; hosted uploads are disabled by configuration.
- `POST /api/v1/research/ask` — evidence retrieval from supported EEG CSV/EDF sources owned by the signed-in Researcher.
- `/api/v1/auth/*` — registration, login, session, CSRF and configured OAuth operations.
- `/api/v1/workspaces/*` and `/api/v1/organizations/*` — Researcher organization membership and audit operations.

MRI, DICOM, NIfTI, blood PDF and OCR processing are not part of the current API surface.

## Authorization and data boundaries

1. Account type is selected during onboarding and checked again by backend dependencies.
2. Temporary EEG analysis requires a completed Patient or Researcher account. Research Copilot and organization-management routes remain Researcher-only.
3. Session cookies are HTTP-only. Cookie-authenticated writes require a valid CSRF token.
4. The Vault queries assets by the authenticated user's ID. Non-owners cannot list, download or delete another user's file.
5. Organization endpoints check membership and role at the backend. An organization role does not override Vault ownership.
6. Copilot evidence is loaded only from the authenticated user's selected Vault asset IDs. CSV analysis requires an explicit sampling rate; EDF obtains its sampling information from the header.
7. Manual EEG processing requires a completed Patient or Researcher session, CSRF protection and a `data_consent=true` form value confirming that the source is synthetic or de-identified and that the user is authorised to process it. This acknowledgement is not a legal consent register.
7. The optional LLM receives bounded, extracted evidence only. If no model is configured or evidence is absent, the service returns status information without fabricating a model answer.

## EEG analysis flow

1. A signed-in Patient or Researcher selects a supported EEG recording.
2. The API validates completed onboarding, CSRF/session state, filename extension, configured request limit and format-specific constraints.
3. A format-specific reader validates the recording and extracts EEG channels.
4. The pipeline calculates technical summaries, waveform preview and quality heuristics.
5. The response is returned to the frontend. The source recording is not saved by this endpoint.
6. A user may separately store a de-identified EEG source in the private Vault only when durable uploads are explicitly enabled.

## Security and reliability limits

- Failed password sign-in attempts are throttled per normalized account identifier: five failures per 15-minute window. The current limiter is process-local and must be paired with edge/WAF rate limiting for multi-instance production.
- Hosted Vault uploads remain disabled. Do not enable them until private object storage, backup/restore, retention and consent controls, malware scanning and security review are complete.
- The encrypted PostgreSQL backup workflow requires the configured database and S3 backup secrets. It now fails visibly rather than reporting a successful no-op when required secrets are absent.
- Organization audit events cover selected membership changes, not every file read or analysis operation.
- Email ownership verification, self-service password reset and self-service account deletion are not currently implemented.
- The hosted Vault upload feature remains disabled. The EEG analysis API is temporary processing only; the per-request data-use acknowledgement is not a substitute for ethics approval or a formal consent programme.
- Published prototype notices are available at `/privacy`, `/terms`, `/contact` and `/roadmap`; they are not legal advice or regulatory certification.
- This prototype is not approved for identifiable patient records or clinical decisions.

## Current non-goals

The active product does not provide MRI inspection, blood-report extraction, OCR, clinical interpretation, seizure prediction, treatment recommendations, shared lab datasets or production medical-record compliance.
