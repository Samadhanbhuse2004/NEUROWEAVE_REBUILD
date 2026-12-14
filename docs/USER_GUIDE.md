# NEUROWEAVE User Guide

This guide describes the features that are currently present in the repository and how to use them. Menu names and examples refer to the web application. A planned feature is not described as a working feature.

## 1. Create an account and sign in

1. Open the Overview page.
2. Choose **Sign in** if you already have an account, or **Create account** if you are new.
3. Enter your email address and password. New passwords must contain at least 8 characters.
4. Select **Register new account**. The server creates the account and its secure session together.
5. On the first sign-in, choose one workspace:
   - **Patient / Individual** for organising your personal record metadata and using general educational resources.
   - **Lab / Researcher** for EEG, MRI and Blood research tools and lab/team management.
6. The choice is saved to your account. The server checks the saved role; changing a URL or hiding a menu item does not grant permissions.
7. For later visits, use the same email/password and sign in. The app sends you to your saved workspace.

### Social sign-in

The website displays GitHub and LinkedIn OAuth options. Each remains disabled until both its Client ID and Client Secret have been added to the Render backend environment. Google OAuth compatibility may remain in the backend, but its option is intentionally hidden from the website UI. Clicking a visible provider that is not configured shows the exact variable names and callback URL.

| Provider | Render variables | Callback URL |
|---|---|---|
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/github/callback` |
| LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/linkedin/callback` |

Register the exact callback in each visible provider's developer console. Also set `PUBLIC_APP_ORIGIN=https://neuroweave-rebuild.vercel.app` and confirm `CORS_ORIGINS` includes that origin. Keep every Client Secret in Render's server-side environment. Never add it to `NEXT_PUBLIC_*`, the browser, GitHub source, or chat. Provider app verification/scopes are controlled by each provider. Until the owner adds those credentials, use email/password.

## 2. Patient / Individual workspace

1. Sign in using a Patient account.
2. Open **Patient Workspace**.
3. The dashboard requests the signed-in user's own Vault file list.
4. It displays saved-file count, total file size, upload date of the latest file, recent filenames and file-type categories.
5. The date shown is when a file was added to the Vault, not the date of the medical event in the report.
6. Use the links to open the Vault or one of the modality workspaces.

**Example:** If your account has `sample-eeg.csv` and `sample-blood-report.pdf` in the Vault, the page groups them under EEG/Data and Report/Document. It does not interpret their contents.

**Hosted-demo limitation:** persistent Vault uploads are disabled in the current free prototype configuration. The page should show that storage is disabled. EEG, MRI and Blood analyzers process their selected input temporarily; those inputs do not automatically become Vault records. Do not upload identifiable medical records.

## 3. EEG Signal Lab

1. Sign in with a **Lab / Researcher** account and open **EEG Signal Lab**.
2. For a quick demonstration, click **Load sample into analyzer**. The built-in synthetic CSV is inserted automatically and the sampling rate is set to 256 Hz. It contains 1,024 simulated samples across three channels and is not clinical data. You can also download it or choose your own supported file.
3. Supported file formats are CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF/FIF.GZ, embedded-data EEGLAB SET, and MATLAB MAT.
4. The current UI upload limit is 20 MB. A BrainVision ZIP should contain one recording bundle only.
5. For CSV, enter the sampling rate in Hz (2–4096 Hz). For example, a 256 Hz recording has 256 samples per second. Other formats usually provide their own sampling metadata.
6. Set optional filters. Enter 0 to disable a filter. If both high-pass and low-pass are used, high-pass must be below low-pass. A notch filter can be used for a known mains-frequency component when appropriate to the data.
7. Select **Analyze**. The backend validates the file and calculates per-channel statistics, signal-quality heuristics, a bounded waveform preview and Welch power-spectral-density summaries.
8. Review each channel. The output reports delta (0.5–4 Hz), theta (4–8 Hz), alpha (8–13 Hz), beta (13–30 Hz) and gamma (30–45 Hz) band summaries when the sampling rate/resolution can support them.
9. Review quality flags and processing notes. Export the result CSV from the analyzer if the export control is available.

**Example:** A synthetic wide-format CSV might start with:

```csv
time_s,Fp1,Fp2
0.0000,0.12,0.08
0.0039,0.15,0.11
0.0078,0.10,0.09
```

Set sampling rate to 256 Hz. The values above are illustrative arbitrary source units, not clinical EEG measurements. The analyzer does not infer electrode placement, diagnose epilepsy, predict seizures, or confirm that a signal is clinically normal. The original upload is processed temporarily and is not saved to the Vault.

## 4. MRI Research Lab

1. Sign in with a **Lab / Researcher** account and open **MRI Research Lab**.
2. Select one `.nii`, `.nii.gz`, or `.dcm` file, or a ZIP containing exactly one MR DICOM series.
3. The upload limit is 20 MB. A ZIP containing multiple series is rejected rather than mixed together.
4. Choose **Inspect MRI file**.
5. Review the reported file format, modality, voxel dimensions, voxel spacing, voxel count and slice count.
6. Review the central axial, coronal and sagittal preview images and the notes returned by the inspector.

**Example:** A volume with dimensions 192 × 224 × 160 reports those voxel dimensions and the spacing read from its header. The three images are central-slice technical previews, not a diagnostic radiology workstation. The prototype does not perform lesion detection, segmentation, radiology interpretation or diagnosis. The source is processed temporarily, not stored in the Vault.

## 5. Blood Report Analytics

1. Sign in with a **Lab / Researcher** account and open **Blood Analytics**.
2. Select a searchable laboratory PDF (maximum 20 MB; the parser also enforces a page limit).
3. Choose **Extract** to read selectable PDF text.
4. Review every returned row against the original page. The extractor uses a conservative allowlist of marker names; it does not claim to understand every laboratory format.
5. For each row, check the reported name, numeric value, unit, reference interval, explicit HIGH/LOW flag if present, and 1-based source page.
6. Confirm values manually before reusing them in a research note.

**Example:** If the PDF text contains `Hemoglobin 13.2 g/dL 12.0-16.0`, the extractor may return the value, the reported unit, the stated interval and its source page. If the report omits a unit or interval, the app keeps it missing; it must not invent one.

Scanned-page OCR is optional and currently disabled by the hosted server setting. It needs operator configuration and the Tesseract binary. Even when enabled, OCR is limited to eligible pages without selectable text; OCR confidence is not proof of correctness. The original PDF is processed temporarily, not saved to the Vault. No clinical status or treatment advice is produced.

## 6. Medical Vault

1. Sign in and open **Medical Vault**.
2. The page checks whether backend uploads are enabled and loads only your own file metadata.
3. When durable private storage is available, select one or more supported files, upload, then refresh the list.
4. Use the download control to retrieve your own file. Use delete to remove your own stored file; the API requires a valid session and CSRF token.
5. The list shows file name, size, MIME type, date and a shortened SHA-256 hash.

**Current hosted limitation:** `ENABLE_UPLOADS=false` in the included free-tier prototype configuration. Upload controls therefore remain disabled. The backend's default private directory is not a durable object store. Do not switch uploads on for real data until persistent encrypted storage, backups/restore tests, retention controls, malware scanning and access auditing have been implemented and reviewed.

## 7. Lab Management

This section is for accounts that selected **Lab / Researcher**.

1. Open **Lab Management**.
2. Create a lab using a name such as `Neuroinformatics Study Group`.
3. The creator is recorded as the lab owner.
4. Add an existing registered Researcher by the email they used for NEUROWEAVE.
5. Choose an organization role: Researcher, Technician, Reviewer, or (for the owner) Admin.
6. Owners and admins can see the lab member list and recent audit events. Only permitted managers can add/remove members.
7. A non-owner can leave a lab. An owner must transfer ownership before leaving.
8. Use Refresh after membership changes.

**Example:** Sam creates `EEG Signal Research Group` and invites a colleague by asking them to register as Researcher first. Sam then adds the colleague using their registered email. The current prototype adds existing accounts directly; it does not send email invitations.

## 8. Research Library

Open **Research Library** to find external learning resources:
- MNE-Python: electrophysiology/EEG data processing.
- OHIF: web-based medical image viewer project.
- Orthanc: DICOM server and archive tooling.
- PhysioNet: physiological signal datasets.

Read each project's documentation and dataset license before using an external tool or dataset. A link in the library does not mean that the tool is installed or integrated into NEUROWEAVE.

## 9. Team & Mission

The Team page lists the project contributors and their public professional profiles:
- **Samadhan Bhuse** — Project Lead.
- **Swayam Lavange** — Project Collaborator.

## 10. Recommended college demonstration

Use synthetic or properly de-identified sample data and demonstrate in this order:

1. Open Overview and show the animated landing page.
2. Register a fresh demo account, complete the Patient/Researcher choice, then sign out and sign back in.
3. Show that a Patient account sees its personal workspace and cannot call Researcher-only processing APIs.
4. Use a synthetic EEG CSV to show sampling-rate input, channel statistics, band summaries and quality flags.
5. Use a small public sample NIfTI/DICOM dataset to show MRI dimensions, spacing and three central-slice previews.
6. Use a searchable synthetic lab PDF to show source-page/unit/reference-interval traceability and manual verification.
7. Show the Vault storage-disabled notice so the audience understands that the free demo does not promise permanent file storage.
8. Sign in as a Researcher, create a lab, add a second already registered Researcher account, and show member roles/audit events.
9. Finish with Research Library and Team & Mission.

## 11. Important boundaries

NEUROWEAVE is an educational research prototype, not a medical device or production medical-record system. It does not diagnose, predict seizures, interpret radiology, recommend treatment or replace a qualified clinician. Use synthetic or de-identified files only. A successful technical extraction is not medical validation.
