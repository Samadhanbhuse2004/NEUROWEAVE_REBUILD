# NEUROWEAVE — Rebuild Foundation

A research and portfolio platform for EEG, MRI, blood-report and longitudinal health-data workflows.

## Product boundaries
- Public: landing page, project documentation, research demos using synthetic/de-identified data.
- Private (backend): user accounts, uploaded reports, report metadata and personal timelines.
- Clinical safety: research/decision-support only. No diagnosis, treatment recommendation or emergency triage.
- Never commit real medical reports, credentials, `.env` files, or private uploads to Git.

## Stack
- Frontend: Next.js App Router, TypeScript, Tailwind CSS, Recharts-ready component structure.
- API: FastAPI, Pydantic settings, SQLAlchemy-ready layout.
- Initial persistence: SQLite for local development; migrate to PostgreSQL for deployment.
- Storage: private local folder in development; use private object storage in production.

## Run locally
### Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000.

### Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```
API docs: http://localhost:8000/docs

## Current foundation
- Public responsive research/portfolio landing dashboard.
- Navigation for EEG, MRI, blood analytics, vault, research and team.
- FastAPI health endpoint and safe upload endpoint scaffold.
- Upload allow-list, size cap, random server-side filenames, private storage path.
- Security and clinical-safety documentation.

## Next implementation milestones
1. Database models + authentication + per-user authorization.
2. Private report vault, file lifecycle, audit log and consent.
3. EEG: EDF/CSV ingestion, MNE preprocessing, quality checks and feature extraction.
4. MRI: DICOM/NIfTI metadata and viewer pipeline.
5. Blood reports: OCR with human-confirmed extracted values and reference-range provenance.
6. Reproducible ML experiments, validation, explainability and dataset cards.
7. Deployment, monitoring, backups, privacy review and accessibility testing.

This is a development foundation, not a clinically validated medical device or production-ready medical records system.
