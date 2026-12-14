# NEUROWEAVE platform reliability and research roadmap

Updated: 2026-12-14

This document records the implementation boundary and the next engineering steps. NEUROWEAVE is a student research/education prototype, not a clinical product or medical device.

## Changes in this revision

- Added a non-blocking client-side session check to the Next.js application shell. The public UI renders immediately; on protected routes, a confirmed 401/403 redirects to `/account`. Network, CORS, cold-start or 5xx failures never blank the entire app. All private data and operations remain protected by backend authorization.
- The account page now presents registration and sign-in as the entry flow, asks new users to choose Patient / Individual or Lab / Researcher, and redirects successful sign-ins to the workspace hub.
- Added an explicit note that Google/GitHub/LinkedIn sign-in is not active until OAuth applications, secrets and callback URLs are configured. The UI does not pretend that non-functional social buttons work.
- Added claim-level Proof Threads to the Research Copilot: supported statements require request-scoped PDF, EEG or MRI source locators; unlinked claims are omitted; selected source references navigate to the matching evidence item.
- Added deterministic review flags for blood-report unit/value/reference-range differences and extracted HIGH/LOW flags that conflict with the same row's reference interval.
- Added OpenAI-compatible AI API support using backend-only environment variables, with Ollama retained as an alternative.
- Added opt-in, per-request AI consent. Evidence retrieval remains available when consent is off; no model request is made by default.
- Added explicit “What NEUROWEAVE Cannot Determine” limitations and provider-processing disclosure in the Research Copilot.
- Existing backend account, session, researcher-organization, membership and audit tables remain the source of truth. The client must never grant roles by itself.

## Known deployment constraints (do not bypass)

- The primary application is the Next.js frontend hosted on Vercel. Its `/api/v1/*` route handlers proxy supported requests to the Render API using server-side configuration. A legacy GitHub Pages static demo also exists; it is not the primary authenticated application and must not be treated as a secure backend-for-frontend.
- The configured Render Blueprint uses a Free web service and sets `ENABLE_UPLOADS=false`. The Vault upload API is therefore intentionally disabled.
- Render documents that Free web services have an ephemeral filesystem and do not support persistent disks. Files written to local storage can be lost on restart, spin-down or redeploy. The current Vault implementation writes file bytes to the backend filesystem; enabling it on this free service would risk data loss.
- The current Render free Postgres offering is also time-limited and has no backups. It is suitable for demos, not a dependable store for real medical records.
- EEG, MRI and blood PDF analysis endpoints currently process files temporarily and explicitly return `storage: not_persisted`. This is separate from the private Vault.
- A working email/password account does not mean that file storage is enabled. Keep Vault uploads disabled until durable object storage or an appropriately persistent service is configured and tested.

## Authentication and session design

- The global UI gate is intentionally non-blocking because the static GitHub Pages frontend and Render API are cross-origin. It is a navigation convenience only, never an authorization boundary. Private API endpoints must reject unauthenticated requests even if the client renders a workspace shell.

Current implementation:
- Email/password registration and sign-in.
- Password hashes (Argon2/bcrypt support).
- Random opaque server-side sessions stored as hashes in the database.
- HttpOnly session cookie, CSRF token for state-changing requests.
- Patient and Researcher account types; backend checks researcher-only organization operations.
- Membership roles and organization-management audit events.

Before enabling external users:
1. Prefer a same-site deployment for the frontend and API (or a backend-for-frontend proxy) so browser third-party-cookie restrictions do not break sessions.
2. Configure the existing Google, GitHub and LinkedIn OAuth Authorization Code integrations. Create provider applications, register the exact HTTPS callback URLs, and store client IDs/secrets only in backend environment secrets. Validate each provider's allowed scopes and callback requirements; never put client secrets in frontend variables.
3. Add email verification, password reset, login rate limiting, session rotation/revocation UI, account deletion and security-event logging.
4. Add automated tests for login, logout, expired sessions, CSRF, CORS, cookie behavior on Safari/Firefox/Chrome, role boundaries and direct API access.
5. Ensure all workspace API calls include credentials and all mutating calls include CSRF protection. Do not rely on client-side route gating as the authorization boundary.

OAuth provider setup requires administrator-owned credentials:
- Google Cloud OAuth Web Client ID/Secret and approved HTTPS callback URL.
- GitHub OAuth App Client ID/Secret and approved callback URL.
- LinkedIn OpenID Connect Client ID/Secret and approved HTTPS callback URL.
No credentials are committed to the repository. The provider endpoints are present in code, but provider sign-in remains disabled until valid credentials are configured in the backend environment.

## Durable data architecture

Recommended separation:
- PostgreSQL: users, verified identities, roles, organizations, consents, file metadata, analysis jobs/results, provenance and audit events.
- Private S3-compatible object storage (for example, Cloudflare R2 or AWS S3): original uploads and generated artifacts. Use private buckets, short-lived signed URLs, encryption, lifecycle/retention rules and per-user authorization checks.
- Worker queue: long-running OCR, EEG, MRI and ML jobs; store job state and immutable analysis provenance in Postgres.
- Backups and restore drills: encrypted database backups plus object versioning/replication where available.

Before enabling Vault uploads:
- Implement an object-storage adapter; do not simply set `ENABLE_UPLOADS=true` on the existing ephemeral filesystem.
- Enforce per-file and per-account quotas, allowed MIME/signature checks, malware scanning where appropriate, safe filenames, upload size limits, private access and delete propagation.
- Add consent/retention settings, export and deletion workflows, access audit events and operational monitoring.
- Test upload → list → download → delete and verify data survives deployment/restart.
- Keep identifiable patient data out of the student demo until a formal privacy/security review and applicable legal requirements are addressed.

## File ingestion and analysis improvements

- Use a single authenticated upload client with session preflight, CSRF handling, request IDs, progress, cancellation, retry policy and clear errors.
- Preserve original file hashes, source format, parser version, parameters, timestamps, sampling rate/units, source page/series and warnings.
- Distinguish temporary analysis from saved Vault records in every screen and API response.
- For scanned PDFs, expose OCR availability and per-field confidence; require human verification of values, units and reference intervals.
- For MRI, keep technical metadata and previews separate from radiological interpretation; support DICOM series validation and orientation checks.
- For EEG, validate sampling rate, channel labels, units, montage and annotations; show artifact/quality flags and processing parameters.

## AI, ML, NLP and data-science research

Build a reproducible research pipeline, not a diagnostic chatbot:
1. Dataset registry with source, license, de-identification status, inclusion criteria and data dictionary.
2. Patient-level (not window-level) train/validation/test splits to prevent leakage; keep external-site validation separate.
3. Baseline models first: logistic regression, random forest and gradient boosting, then calibrated deep-learning baselines only when the dataset supports them.
4. Report sensitivity, specificity, precision, recall, F1, AUROC/AUPRC, calibration, confidence intervals and subgroup performance; publish confusion matrices and error analysis.
5. Use MNE-Python for EEG preprocessing and documented feature extraction; record filters, reference, sampling rate and artifact handling.
6. MRI research should start with public, licensed, de-identified datasets and validated segmentation/registration libraries. Do not train on private patient files without explicit consent and governance.
7. Blood-report NLP should combine OCR/text extraction with schema validation, unit normalization, reference-range provenance and confidence; never silently convert ambiguous values.
8. The Research Copilot currently retrieves only the signed-in Researcher account's own Vault evidence. With explicit per-request consent, it may send de-identified structured summaries to the configured AI API or Ollama endpoint. Claim-level source locators are validated and unlinked claims are omitted; locator validation does not prove semantic or clinical correctness. The patient-facing multimodal AI session and cross-session reasoning remain separate future work.
9. Every model needs a model card: intended research use, prohibited use, training data, limitations, metrics, bias assessment and version.

## Acceptance checklist

- [ ] Fresh browser visit opens the sign-in/register screen.
- [ ] Registering as Patient opens Patient workspace; Researcher opens Research workspace.
- [ ] Signed-out direct visits to every protected route are redirected to sign-in.
- [ ] Signed-in direct visits survive refresh and browser navigation.
- [ ] Expired/revoked sessions show a clear sign-in message, not a raw authorization error.
- [ ] CORS, cookies and CSRF pass tests in Chrome, Firefox and Safari.
- [ ] Uploads remain visibly disabled until durable private storage is configured.
- [ ] Upload/list/download/delete survive redeploy and restore tests before production use.
- [ ] All file processing reports whether content was stored or temporarily processed.
- [ ] AI/ML results are reproducible, versioned, evidence-linked and explicitly non-clinical.
- [ ] Automated frontend build, backend tests, dependency audit and security checks pass.

## References

- Render Free service limitations: https://render.com/docs/free
- Render persistent disks: https://render.com/docs/disks
- Google OAuth web-server flow: https://developers.google.com/identity/protocols/oauth2/web-server
- Google OAuth security policies: https://developers.google.com/identity/protocols/oauth2/policies
