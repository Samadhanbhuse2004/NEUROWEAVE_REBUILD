# NEUROWEAVE User Guide

NEUROWEAVE is an educational EEG research prototype. Use synthetic or properly de-identified recordings only. It is not a medical device and does not diagnose, predict seizures or recommend treatment.

## 1. Create an account and choose a workspace

1. Open the Account page and register with an email address and password.
2. Complete the first-time workspace choice:
   - **Patient / Individual** for a personal, owner-scoped view of saved EEG records.
   - **Lab / Researcher** for EEG analysis, Research Library tools and lab membership management.
3. Sign in with the same account on future visits. Sessions are server-managed and use an HTTP-only cookie.

## 2. Patient workspace

The Patient page shows file metadata belonging to the signed-in account, such as saved-file count, stored size and upload dates. It does not infer when a medical event occurred or interpret EEG findings. In the hosted free-tier deployment, persistent Vault uploads are disabled, so the page may show only an illustrative sample entry.

## 3. EEG Signal Lab

The EEG analyzer is available to signed-in Patient or Researcher accounts with completed onboarding. Use synthetic or properly de-identified EEG files only; source files are processed temporarily and are not saved to the Vault. Lab Management and Research Copilot remain Researcher-only.

Supported recording formats:
- CSV — wide table with one numeric column per EEG channel; provide the sampling rate.
- EDF / EDF+ — sampling rate and channel information are read from the recording.
- BrainVision ZIP — one flat `.vhdr`, `.eeg` and `.vmrk` triplet.
- BDF, FIF/FIF.GZ, embedded-data EEGLAB SET and MATLAB MAT.

The default upload limit is 20 MB. The processor enforces sampling, sample-count and channel limits. Large files may still exceed the free backend's available memory even when they meet the request-size limit.

Typical output includes per-channel statistics, a waveform preview, Welch PSD band-power estimates, optional filter settings and basic signal-quality heuristics. These are technical research summaries in the source signal's units, not clinically validated measurements. The original analysis input is processed temporarily and is not automatically stored in the Vault.

For recordings with at least three usable non-flat EEG channels and enough samples, the upload form also offers **Separate mixed sources (ICA)**. This optional FastICA step estimates statistically independent component traces and their relative channel mixing weights. It is an exploratory source-separation aid: components may include neural activity or eye, muscle and electrical artefacts; their order, sign and scale are arbitrary; and their weights do not localize activity to a specific brain region. NEUROWEAVE does not automatically remove, diagnose or medically classify components.\n\nThe waveform viewer supports two modes. **Auto** selects a readable time window and replay pace from recording duration and rendered channel-point density, then advances the highlighted channel while playback runs. **Manual** leaves playback speed, zoom (1×–16×) and channel choice under the operator’s control. Auto settings affect only the display and replay pace; they do not alter source samples, analysis values or recorded timestamps. Both modes keep channel traces synchronized and show playback time. Signal filters remain manual.

## 4. Medical Vault

The Vault is designed for owner-scoped EEG research files. The accepted upload extensions are CSV, EDF, BDF, FIF/FIF.GZ, SET, MAT and a BrainVision ZIP bundle. Standalone BrainVision component files, MRI/NIfTI/DICOM files, blood-report PDFs and image files are not accepted.

Persistent uploads are disabled in the hosted deployment until durable private object storage, backup/restore, retention controls and an operational security review are configured. When enabled in a controlled deployment, list, download and delete actions are restricted to the signed-in owner.

## 5. EEG Research Library and Copilot

The Research Library links to EEG-focused resources such as MNE-Python and PhysioNet.

Research Copilot accepts EEG CSV and EDF/EDF+ files already stored in the signed-in Researcher's private Vault. It extracts bounded technical evidence before optionally calling an operator-configured Ollama model. If no model is configured, it returns structured evidence and does not invent an AI answer. Source IDs are checked against the evidence sent to the model.

Because hosted Vault uploads are disabled, a new hosted account may have no private source files to select. The Copilot does not analyse MRI files, blood reports or arbitrary documents.

## 6. Lab management

Researcher accounts can create a lab, add already-registered Researcher accounts, assign supported roles and review basic organization audit events. The prototype does not send invitations and does not share private Vault files or datasets between lab members. Each Vault remains owner-scoped.

## 7. Retired routes and troubleshooting

The former MRI and Blood pages redirect to the EEG workspace. Their API endpoints are not registered by the current backend.

- **Backend waking or timeout:** a free hosted service may need time to start after inactivity. Retry after the backend status is connected.
- **EEG analysis disabled:** check that the backend operator enabled `ENABLE_EEG_ANALYSIS=true`.
- **Vault upload disabled:** this is intentional in the hosted deployment; do not try to bypass it.
- **No Copilot sources:** the Copilot currently lists only stored CSV and EDF/EDF+ EEG files.
- **Sign-in fails:** confirm the database is reachable, cookies are allowed and the backend's public origin/CORS settings match the frontend.

Never upload identifiable patient data to the public prototype. Have a qualified clinician interpret real health information.
