# NEUROWEAVE

**Multimodal Neuroscience Research & Evidence Intelligence Platform**  
*Connecting brain signals, medical evidence and computational intelligence.*

Creator: **Samadhan Bhuse**  
Status: **Research concept and initial engineering scaffold**

> NEUROWEAVE is an educational and computational research platform concept. It is not a medical device and does not diagnose, prevent or treat epilepsy or any other condition.

## What this project is intended to explore

- A source-linked evidence graph connecting documents, observations, datasets and experiments.
- An EEG research lab for supported EDF/BDF data, signal inspection and reproducible processing.
- An MRI exploration workspace for supported original imaging formats.
- Structured extraction and human verification of laboratory report values.
- Chronological research timelines.
- Subject-aware machine-learning evaluation and experiment auditing.
- An interactive neuroscience learning atlas with properly attributed media.

## Current implementation status

This repository package is a **starter scaffold and project blueprint**, not a completed platform. The services currently contain minimal health-check foundations and documentation. EEG processing, MRI rendering, authentication, database-backed case management, AI model training and the evidence graph remain planned implementation work.

## Technology direction

| Layer | Proposed technology |
|---|---|
| Web | Next.js, React, TypeScript, Tailwind CSS |
| Application API | Node.js, Express, TypeScript |
| Scientific service | Python, FastAPI, MNE-Python, NumPy, SciPy, PyTorch |
| Data | PostgreSQL, SQL, Prisma |
| Quality | pytest, Vitest, Playwright, GitHub Actions |
| Visualization | Plotly/Recharts, SVG, optional Three.js |

## Repository layout

```text
apps/web/          Next.js web application scaffold
services/api/      Node.js / Express API scaffold
services/ml/       Python / FastAPI scientific-service scaffold
database/          Initial relational schema direction
docs/              Architecture, methodology, privacy, roadmap and demo notes
.github/workflows/ CI foundation
```

## Local setup

Requirements: Node.js 20+, Python 3.11+, Git. PostgreSQL is optional until database-backed features are implemented.

### Web app

```bash
cd apps/web
npm install
npm run dev
```

### Node API

```bash
cd services/api
npm install
npm run dev
```

### Python service

```bash
cd services/ml
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

On macOS, use `python3` and run one service at a time on an 8 GB machine where practical.

## Privacy rules

- Never commit personal medical documents, EEG recordings, MRI files, prescriptions or identifiers.
- Use synthetic demonstration data in public examples.
- Do not send private case files to external AI services without explicit consent.
- Check each external dataset's access policy, licence and citation requirements.
- A photographed printed MRI film is not equivalent to original DICOM/NIfTI data.

## Public research data

- [PhysioNet CHB-MIT Scalp EEG Database](https://physionet.org/content/chbmit/1.0.0/)
- [OpenNeuro](https://openneuro.org/)

See [docs/DATASET_SOURCES.md](docs/DATASET_SOURCES.md).

## Project documents

- [Product brief](docs/PRODUCT_BRIEF.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Research methodology](docs/RESEARCH_METHODOLOGY.md)
- [Dataset sources](docs/DATASET_SOURCES.md)
- [Privacy and security](docs/PRIVACY_AND_SECURITY.md)
- [Roadmap](docs/ROADMAP.md)
- [College demo script](docs/DEMO_SCRIPT.md)
- [Publishing guide](docs/PUBLISHING_GUIDE.md)

## Contributors and contact

Project creator and publisher: **Samadhan Bhuse**.  
Contact details and collaboration links should be added by the creator after verification; no unconfirmed email address or institutional affiliation is published here.
