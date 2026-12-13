# NEUROWEAVE Dual-Workspace Architecture

**Product direction:** one platform, two user journeys, shared evidence-first processing.

This document is the implementation blueprint for the Patient / Individual and Lab / Researcher workspaces. It describes the target architecture; it does not claim that planned permissions, storage or clinical validation already exist.

## 1. Product boundary

NEUROWEAVE is an educational and research software prototype for organising neurological and related health evidence. It is not a medical device and does not diagnose, predict seizures, recommend treatment or replace a qualified clinician.

The platform has two distinct workspace experiences:

- **Patient / Individual:** organise a person's own records over time, understand what source documents state, and prepare a source-linked review pack for a clinician.
- **Lab / Researcher:** manage de-identified datasets, batch processing, cohorts, annotations, model experiments and reproducible research outputs.

Both journeys use the same modality adapters and evidence model, but they must not share data by default.

## 2. Existing foundation observed in the repository

The current codebase already includes:

- Next.js App Router frontend and FastAPI backend.
- Account registration/login with HTTP-only sessions and CSRF checks.
- Owner-scoped private Vault endpoints for list, download and delete.
- EEG analysis routes for supported research formats.
- MRI NIfTI/DICOM inspection with technical metadata and orthogonal slice previews.
- Blood-report PDF extraction with source-page references and manual-verification caveats.
- An optional local Research Copilot that receives bounded structured evidence.

Important current limitations:

- User accounts now have a self-selected `patient` or `researcher` type. Lab organizations and owner/admin/researcher/technician/reviewer memberships are implemented, including backend membership checks.
- The hosted free deployment sets `ENABLE_UPLOADS=false`; persistent Vault uploads are therefore disabled there.
- The free deployment uses temporary analysis processing and does not provide production-grade durable medical-file storage.
- Patient longitudinal timeline and lab-shared file/dataset storage are not yet implemented. Organization management has an application-level audit log for lab creation and membership changes; clinical validation is not present.
- The public UI is not itself a private patient portal. Use synthetic or properly de-identified test data only.

## 3. Workspace journeys

### Patient / Individual

1. Create and verify an account; complete consent and profile setup.
2. Upload or import records only after private storage, access controls and retention policies are production-reviewed.
3. Classify each asset as EEG, MRI, blood/lab report, clinical document or other.
4. Preserve source date, source organisation, modality, original file reference and extraction status.
5. Show a health timeline with original source and extracted fields side by side.
6. Let the user review/correct extracted values before they become part of a consolidated summary.
7. Generate a clinician-facing review pack that links every statement to its source page, imaging study or signal segment.
8. Allow controlled sharing, expiry/revocation, export and deletion.

Patient outputs must use plain language and distinguish: source-reported facts, software-derived technical measures, AI-generated explanations and clinician-confirmed interpretations.

### Lab / Researcher

1. Create a lab organisation and define its owner/admin/researcher/technician/reviewer membership.
2. Import de-identified datasets from controlled file upload or approved institutional sources.
3. Run schema, format, completeness, unit, signal-quality and imaging-series checks.
4. Create versioned cohorts with explicit inclusion/exclusion criteria.
5. Run modality-specific pipelines with pinned software/model versions and parameters.
6. Store experiment manifests, metrics, outputs and reviewer annotations.
7. Compare runs and export reproducible, permission-checked research artifacts.

Lab users must not be able to browse or infer patient workspaces or other lab tenants.

## 4. Shared processing architecture

```text
Patient workspace ─┐
                   ├─ Identity + consent + authorization
Lab workspace ─────┘
                           |
                    Upload / import gateway
                           |
               Validation + malware/file checks
                           |
             Private object storage + asset metadata
                           |
          Modality adapters (separate, versioned workers)
             /              |              \
          EEG              MRI          Blood/PDF
       MNE-Python       DICOM/NIfTI     PDF/OCR review
             \              |              /
                 Structured evidence records
                           |
                Provenance and quality checks
                           |
              Evidence-linked multimodal layer
                           |
          Human review + export + audit + monitoring
```

### Modality adapters

- **EEG:** format detection, channel/type checks, sampling-rate validation, signal preview, reference/filter metadata, artifact/quality review and reproducible spectral features. A band-power estimate is not a diagnosis.
- **MRI:** DICOM/NIfTI validation, study/series integrity, orientation/spacing metadata and a proper DICOMweb viewer integration as a separate milestone. Technical slice previews are not radiology interpretation.
- **Blood/PDF:** selectable-text extraction first, optional constrained OCR, source page, original label/value/unit/reference interval and mandatory human confirmation. Never invent missing units or reference ranges.
- **Other records:** keep original file and parse status; do not force unsupported formats through an unrelated parser.

### Evidence record minimum

Every extracted or derived item should carry:

- asset ID and owner / tenant boundary;
- modality and source format;
- source date and ingestion timestamp;
- exact source locator (PDF page, DICOM study/series/image, or EEG time interval/channel);
- parser / pipeline name and version;
- raw extracted value, normalized value and units where applicable;
- quality flags and extraction confidence, with a note that confidence is not an accuracy guarantee;
- reviewer status and reviewer timestamp.

The platform should keep source content, deterministic extraction, model-generated explanation and human-confirmed interpretation as separate record types.

## 5. Authorization and data model target

Do not implement workspace separation only in the frontend. Every API operation must authorize the authenticated principal against the target record and tenant.

Recommended data model additions:

- `organizations`: lab identity, status and policy settings.
- `organization_memberships`: user, organization, role, status and invitation metadata.
- `workspace_profiles`: selected workspace preference; not a security boundary.
- `patient_profiles`: minimal profile metadata with explicit owner/consent relationship.
- `file_assets`: owner, optional organization, storage key, checksum, modality, source date, retention state.
- `analyses`: asset, owner/tenant, pipeline version, structured result and status.
- `evidence_items`: normalized source-linked observations and exact locators.
- `review_events`: reviewer, decision, timestamp and reason.
- `audit_events`: append-only actor/action/resource/time/result metadata.

Suggested lab roles: organisation owner, admin, researcher, technician and reviewer. Keep permissions capability-based (e.g. upload, view, annotate, run analysis, export, manage members) rather than relying on UI labels alone.

Patient ownership and lab tenancy are separate authorization models. A researcher should only see records explicitly assigned to their lab, under a documented lawful basis and approval process.

## 6. Multimodal intelligence safety

The multimodal layer must consume bounded, structured evidence rather than arbitrary raw files whenever possible.

For each generated observation:

1. Require one or more evidence references.
2. Verify that the references exist and belong to the current user/tenant.
3. Preserve the distinction between source fact, algorithmic feature and LLM paraphrase.
4. Mark conflicts, missing modalities and unsupported questions explicitly.
5. Abstain when evidence is insufficient; never fill gaps with plausible medical claims.
6. Keep model name/version, prompt/pipeline version and timestamp for reproducibility.
7. Do not generate diagnosis, seizure prediction, treatment or prognosis claims.

An LLM citation checker verifies reference syntax and membership, not clinical correctness. Clinical use would require appropriate external validation, governance and regulatory assessment before any claim of intended use.

## 7. Security and privacy gates before real patient data

- Strong authentication, verified account recovery and MFA.
- Tenant- and owner-scoped authorization checks on every read/write/export route.
- Encryption in transit and at rest, private object storage, backups and tested recovery.
- Short-lived signed download links; no public static hosting of uploads.
- Malware scanning, file-signature validation, archive-bomb limits and rate limiting.
- Consent, purpose limitation, retention/deletion policy and user export.
- Append-only audit events for record access, changes, sharing and exports.
- Secrets only in server-side environment configuration.
- De-identification review for research datasets and re-identification risk controls.
- Privacy, security, accessibility and legal review before production deployment.

The current free public deployment is for synthetic/de-identified demonstrations only. Its temporary database and disabled Vault upload setting are not suitable for long-term medical record storage.

## 8. Delivery roadmap

### Milestone A — Dual-workspace portal
- Publish the workspace hub and make Patient vs Lab journeys clear.
- Keep status labels honest: available, limited prototype, planned.
- Document target roles and data boundaries.

### Milestone B — Identity and authorization
- Add profile/workspace selection without treating it as authorization.
- Add lab organizations and memberships.
- Add API-level capability checks and tests for cross-user/cross-tenant denial.

### Milestone C — Patient record foundation
- Design consent and patient-owned record models.
- Add durable encrypted object storage, upload scanning, retention, audit and export/delete flows.
- Add a patient timeline using source-linked evidence.

### Milestone D — Research operations
- Add bulk import, dataset QC, de-identification metadata, cohort definitions, annotations and experiment manifests.
- Add reproducible batch jobs and exports.

### Milestone E — Evidence-linked multimodal layer
- Normalize outputs from EEG, MRI and laboratory adapters.
- Add provenance checks, contradiction/missing-data handling and abstention.
- Evaluate outputs on synthetic and appropriately governed datasets.

### Milestone F — Production readiness assessment
- Security and privacy testing, backups/recovery, monitoring, accessibility and operational runbooks.
- Independent clinical and regulatory review before any clinical intended-use claim.

## 9. Definition of done

The two-workspace milestone is complete only when:

- A user can clearly enter the Patient or Lab experience.
- Backend authorization—not just navigation—enforces the corresponding access model.
- Cross-user and cross-lab access tests fail safely.
- Every derived result can be traced to its exact source.
- Synthetic/demo status is visible wherever real patient data is not supported.
- No feature description implies validated diagnosis or treatment advice.


### Patient dashboard implementation status

The `/patient` page now reads the signed-in user's own Vault metadata and presents a recent-file list, extension-based category counts and Vault-added dates. This is an upload-history view only, not a medical timeline or clinical interpretation. It respects the existing owner-only Vault API; it does not expose files to lab members.

## 10. Implementation status — 13 December 2026

The following first backend milestone has been added to the repository:

- Account registration stores `patient` or `researcher`; existing accounts can switch type only while they have no lab memberships.
- Researcher accounts can create organizations and become their `owner`.
- Organizations support `owner`, `admin`, `researcher`, `technician` and `reviewer` memberships.
- Organization owners/admins can add an already registered Researcher account; only owners can appoint or remove admins. Non-owner members can leave their lab; an owner cannot leave until ownership transfer is implemented.
- Members can view their own organization's roster. Non-members receive a not-found response rather than organization details.
- Owners/admins can review the latest organization creation and membership events in the application audit log.
- Alembic migration `8c4f2d9a1b70` adds account types, organizations, memberships and audit events.
- The `/lab` frontend route provides organization creation, roster management, member removal/leave and audit review.

Important boundary: this does not yet implement shared file access or cross-member dataset ownership. Existing Vault files remain private to the uploading user. No invitation email is sent; a Researcher must create an account before being added. The audit log is application-level and does not yet record every file read/download or provide database-level tamper-proof storage.

The next work should add lab-scoped dataset records and per-action audit events, then a consent-aware Patient record timeline. Do not enable real patient records until durable encrypted storage, backups, retention/deletion controls, security review and required governance are in place.

