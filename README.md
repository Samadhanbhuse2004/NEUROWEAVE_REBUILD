# NEUROWEAVE — EEG Research Workspace

NEUROWEAVE is a student-built, EEG-only research and learning prototype. It helps users load EEG recordings, inspect synchronized channel waveforms, estimate frequency-band power with Welch's power spectral density (PSD), review basic signal-quality heuristics and export a reproducible summary.

**It is educational research software, not a medical device.** It does not diagnose epilepsy or any other condition, predict seizures, recommend treatment or replace a qualified clinician.

## Problem statement

Raw EEG recordings can be difficult for students and early researchers to inspect consistently. File formats differ, sampling rates and channel metadata matter, artefacts can affect interpretation, and numerical spectral summaries are hard to explain without context.

NEUROWEAVE addresses this learning problem by bringing a small, reproducible EEG workflow into one web application: input validation, channel-aware waveform viewing, Welch PSD band estimates, simple quality flags, educational explanations and exportable results. The platform keeps technical outputs separate from clinical interpretation.

## What the project does

- **EEG Signal Lab:** reads CSV, EDF/EDF+, BrainVision ZIP bundles, BDF, FIF/FIF.GZ, embedded-data EEGLAB SET and MATLAB MAT recordings through the backend analyzer.
- **Guest sample demo:** runs the bundled synthetic CSV sample locally in the browser. It is synthetic teaching data only; no account, upload or backend call is needed for this path.
- **Manual EEG upload gate:** file selection and temporary analysis are available to signed-in Patient or Researcher accounts with completed onboarding. Each upload requires a data-use acknowledgement, enforced by the API. Lab Management and the Research Copilot remain Researcher-only.
- **Waveform viewer:** shows synchronized channel traces with pause/play and rewind, plus Auto mode (adaptive display window/replay pace and channel focus) and Manual mode (operator-controlled playback speed, zoom and channel selection). Auto mode never modifies source signal data or analysis values.
- **Spectral analysis:** estimates Delta, Theta, Alpha, Beta and Gamma band power with Welch PSD. The result includes an active-channel view and a channel-wise comparison.
- **Optional source separation:** uploads can run MNE-Python FastICA on supported multichannel recordings (at least three usable channels and 256 samples) to show independent component traces and their channel mixing weights. ICA is exploratory: components are not anatomical source locations, and no component is automatically removed or classified.
- **Signal quality:** surfaces basic heuristic flags for supported backend analyses. A missing flag does not certify a recording as artefact-free.
- **Exports:** download JSON, CSV and a PDF summary of the analysis. Reports include source filename, methodology and a UTC generation timestamp.
- **EEG Research Library:** links to learning resources and an evidence-first Research Copilot for a signed-in user's private EEG sources.
- **Accounts and workspaces:** email/password accounts, server-side sessions, role-aware workspaces and protected private APIs.

MRI, DICOM and blood-report analysis are out of scope. The public application is intentionally focused on EEG.

## Screenshots

The repository source has a public homepage, EEG sample demo, waveform viewer and result exports. Production screenshots were not captured during this repository update, so no placeholder or unverified screenshot is presented as a real capture. For a project submission, capture and add these current screens under `docs/images/`:

1. `homepage.png` — homepage hero and Try sample EEG demo button.
2. `eeg-demo-results.png` — sample analysis overview and channel-wise band-power chart.
3. `waveform-controls.png` — multi-channel waveform with playback and zoom controls.
4. `pdf-report.png` — exported PDF opened in a PDF viewer.

Then embed them here using relative Markdown image paths.

## Architecture

```mermaid
flowchart TD
    U[Student / Researcher] --> W[Next.js frontend on Vercel]
    W --> G[Guest synthetic EEG demo]
    G --> L[Browser-side Welch PSD]
    L --> R[Waveform, band chart and PDF / CSV / JSON]
    W --> A[Same-origin /api/v1 proxy]
    A --> B[FastAPI backend on Render]
    B --> P[Format parsers and EEG signal processing]
    P --> D[(PostgreSQL metadata and accounts)]
    B --> V[Protected Vault and Research APIs]
    V --> D
    R --> H[Human review and educational context]
    H --> N[No automated diagnosis]
```

The guest sample path is deliberately separate from authenticated uploads. User-provided recordings and private Vault / Copilot APIs remain subject to session and CSRF controls. In the hosted free deployment, persistent private uploads remain disabled until durable private object storage and recovery controls are configured.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, CSS Modules |
| Backend | Python, FastAPI, Pydantic |
| Signal processing | NumPy / SciPy, MNE readers, scikit-learn FastICA, Welch PSD implementation |
| Database | PostgreSQL with Alembic migrations |
| Authentication | Password hashing, HTTP-only server-side sessions, CSRF protection |
| Hosting | Vercel frontend, Render FastAPI service |
| CI | GitHub Actions for typechecking, build, tests and deployment smoke checks |

## EEG processing notes

The CSV analyzer expects a wide table with one numeric EEG channel per column and a supplied sampling rate. The built-in sample contains 1,024 simulated samples at 256 Hz across three illustrative channels.

The backend's nominal band ranges are:

| Band | Frequency range | General educational association |
| --- | ---: | --- |
| Delta | 0.5–4 Hz | Slow activity often seen in deep sleep |
| Theta | 4–8 Hz | May increase during drowsiness and light sleep |
| Alpha | 8–13 Hz | Often present in relaxed wakefulness, especially eyes closed |
| Beta | 13–30 Hz | Commonly associated with alertness and active mental processing |
| Gamma | 30–45 Hz | Higher-frequency activity; scalp recordings can include muscle artefact |

These are broad learning descriptions, not diagnostic criteria. Frequency limits, montage, reference, sampling rate, filtering, age, sleep state, medication, artefacts and recording conditions affect the result. The Nyquist frequency is half the sampling rate; bands above it cannot be fully resolved.

### Optional ICA source separation

For a signed-in upload, the operator can enable **Separate mixed sources (ICA)**. The backend uses MNE-Python FastICA after the selected filter settings and anti-aliased downsampling to a maximum fitting rate of 256 Hz. At least three non-flat EEG channels and 256 fitting samples are required. The result includes bounded component waveform previews, relative component activation variance and normalized channel mixing weights.

ICA assumes a linear mixture of statistically independent sources. Components can represent neural activity or non-neural artefacts (for example eye, muscle or electrical activity). Component ordering, polarity and scale are arbitrary; variance share is descriptive, not a measure of clinical importance. Channel mixing weights do not localize a source in the brain. NEUROWEAVE does not automatically remove components, identify a pathological source or produce a diagnosis.

## Local development

### Prerequisites

- Node.js 22 or a compatible version supported by the repository's CI.
- npm.
- Python 3.11+ (use the version pinned by the backend deployment if different).
- PostgreSQL for authenticated backend workflows.

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

Open the local Next.js URL printed by the development server. Use **Try sample EEG demo** or visit `/eeg?demo=1` to run the built-in synthetic demo without signing in.

### Backend

```bash
cd backend
python -m venv .venv
# Activate the virtual environment for your operating system.
python -m pip install -r requirements-dev.txt
```

Configure the environment before starting the API:

```bash
cp .env.example .env
# Edit .env locally; never commit real secrets.
```

Set at least `DATABASE_URL`, a strong `JWT_SECRET`, allowed frontend origin / CORS settings and the intended feature flags. Apply migrations and start FastAPI:

```bash
alembic upgrade head
uvicorn app.main:app --reload
```

Set `NEXT_PUBLIC_API_URL` only when the frontend is not using the configured same-origin Vercel proxy. The production Vercel frontend uses same-origin `/api/v1` routing to the FastAPI service. Set `ENABLE_EEG_ANALYSIS=true` on the backend only when the service is configured and ready.

### Checks

```bash
cd frontend
npm run typecheck
npm run build
```

Backend checks (from `backend/`):

```bash
python -m pytest
```

The GitHub Actions workflow also runs the repository's configured dependency audit, backend tests, container build and smoke checks. A green build does not, by itself, prove that production cookies, database connectivity, file storage or external services are healthy.

## Limitations and safety

- The application is a student research prototype, not a certified or regulated medical device.
- Results are technical estimates and simple quality heuristics, not diagnoses, seizure predictions, treatment recommendations or clinical alerts.
- The guest demo uses an openly bundled synthetic teaching waveform. It is not a patient recording and must not be presented as clinical evidence.
- Uploaded EEG analysis requires a signed-in account and an available backend; guest access applies only to the bundled synthetic sample.
- The hosted public deployment has private persistent uploads disabled. Do not upload identifiable patient data.
- The local synthetic demo does not calculate backend signal-quality heuristics or apply backend filtering.
- CSV channel columns must be numeric waveform samples, not precomputed feature tables or event labels.
- Supported format details, sample-size limits and parser limitations are described in the EEG Signal Lab and backend code.
- Model-generated research text is optional and must be reviewed against its cited source material. The Research Copilot does not provide medical advice.

## Data handling and privacy

The guest synthetic demo runs in the browser. Manual EEG analysis sends the selected source to the backend for temporary processing and does not save that source file to the Vault. The EEG analysis API requires a completed Patient or Researcher session and a per-request data-use acknowledgement that the file is synthetic or properly de-identified and that the user is authorised to process it. This acknowledgement is a basic safeguard, not a legally reviewed consent-management system or proof of ethics approval. Account and state-changing Vault APIs use server-side sessions and CSRF checks. Hosted persistent Vault uploads remain disabled. Use synthetic or appropriately de-identified recordings only.

The project now publishes [Privacy & Data Use](/privacy), [Terms of Use](/terms), [Contact](/contact) and [Status & Roadmap](/roadmap) pages. Email ownership verification, self-service password reset, self-service account deletion and a fixed retention guarantee are not implemented. Failed-login throttling is process-local; a multi-instance production service would need distributed edge/WAF limits and security review. Do not treat these notices as regulatory certification or legal advice.

## Recovery and operations

See [PostgreSQL backup and recovery runbook](docs/POSTGRES_BACKUP_RECOVERY.md) for backup, retention, restore-test and database migration guidance. Verify encrypted backup and restore independently; application smoke tests are not a database recovery test.

## Trust and project information

- [Privacy & Data Use Notice](https://neuroweave-rebuild.vercel.app/privacy)
- [Terms of Use](https://neuroweave-rebuild.vercel.app/terms)
- [Contact the team](https://neuroweave-rebuild.vercel.app/contact)
- [Status and roadmap](https://neuroweave-rebuild.vercel.app/roadmap)

## Project links

- Repository: https://github.com/Samadhanbhuse2004/NEUROWEAVE_REBUILD
- Production site: https://neuroweave-rebuild.vercel.app/
- API health: https://neuroweave-api-vive.onrender.com/api/v1/health

## Academic presentation

For a viva or portfolio review, be prepared to explain sampling rate, Nyquist frequency, Welch PSD, the five broad frequency bands, artefact limitations, channel-wise summaries, privacy boundaries and why the application intentionally avoids diagnosis.
