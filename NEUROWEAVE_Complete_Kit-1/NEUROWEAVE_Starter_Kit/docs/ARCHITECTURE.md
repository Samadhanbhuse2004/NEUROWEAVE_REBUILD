# Architecture

## System boundary

NEUROWEAVE is designed as a local-first research application with a public informational website and a separately authenticated private workspace.

```text
Browser (Next.js / React / TypeScript)
          |
          v
Node.js API (Express / OpenAPI / AuthZ)
          |                         |
          v                         v
PostgreSQL + SQL             Python FastAPI service
          |                         |
          v                         v
Evidence metadata            MNE / NumPy / SciPy / PyTorch
          |                         |
          +------------+------------+
                       v
              Evidence provenance graph
```

## Service responsibilities

### Web application

Presentation, accessible navigation, document inspection UI, chart rendering and client-side validation. Heavy scientific transforms should not run in the browser.

### Node.js API

Authentication and authorization boundary, case/document metadata, upload orchestration, validation, audit events and API contracts.

### Python scientific service

Format-specific scientific ingestion, EEG signal transforms, feature extraction, statistical analysis and model evaluation. The service should return metadata and computed outputs, not medical diagnoses.

### Database

Store users, workspaces, source metadata, page references, study metadata, processing runs, feature tables, experiment configurations, citations and audit events. Large binaries should use a private object-storage adapter or local development storage rather than being stored directly as large SQL blobs.

## Core data model

- User
- Workspace / Case
- Document and DocumentPage
- EEGRecording, EEGChannel, EEGSegment
- MRIStudy and MRIAsset
- LaboratoryPanel and LaboratoryMeasurement
- TimelineEvent
- Dataset and DatasetVersion
- ProcessingRun and FeatureSet
- ModelExperiment and EvaluationMetric
- EvidenceLink and Citation
- AuditEvent

## Evidence graph contract

Every evidence edge should preserve: source entity, target entity, relation type, source locator (page/channel/time range), creation time, transformation version and optional confidence/verification state.

## API conventions

- Version endpoints under `/api/v1`.
- Validate request bodies and file types.
- Use OpenAPI schemas.
- Return stable error codes and request IDs.
- Require authorization for private case resources.
- Keep health endpoints free of sensitive information.

## Mac M1 constraint

The initial developer target is Apple Silicon with 8 GB RAM. Avoid mandatory local GPU, Kubernetes and large always-on services. Use small dataset subsets and lazy-load visualization libraries.
