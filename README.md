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
- FastAPI backend scaffold (not yet connected to the frontend)
- Planned: PostgreSQL + Prisma, private object storage, authentication, Ollama, MNE-Python and DICOMweb/OHIF

## Next engineering milestones
1. Add authentication, user ownership and audit logging.
2. Add PostgreSQL data models for users, patients, records, file metadata and review status.
3. Add authenticated private file storage; never expose uploads through a public static site.
4. Add validated EEG ingestion and signal processing with MNE-Python.
5. Add DICOM/NIfTI viewing through a dedicated imaging pipeline.
6. Add report extraction with source-page references and human confirmation.
7. Add a local AI service through Ollama with explicit model/version and safety boundaries.
8. Add tests, deployment hardening, backups, accessibility and privacy review.

The public GitHub Pages website is separate from this Next.js workspace. The Pages workflow publishes only the repository-root static website.
