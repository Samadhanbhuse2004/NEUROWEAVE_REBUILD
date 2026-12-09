# Privacy and Security

## Public/private separation

Public repository contents may include source code, documentation, synthetic examples and properly attributed references. Private workspaces may contain user-uploaded reports and original recordings.

## Prohibited public content

- Personal medical reports or prescriptions.
- MRI/DICOM/NIfTI files belonging to a private individual.
- Private EEG/BDF/EDF recordings.
- Names, phone numbers, addresses, dates of birth or patient IDs.
- API keys, passwords, OAuth tokens and `.env` files.

## Required safeguards before a public push

1. Review `git status` and staged files.
2. Inspect staged file names and sizes.
3. Search for secrets and identifiers.
4. Confirm raw/private data directories are ignored.
5. Review the commit diff before pushing.

## AI processing policy

External AI services must be opt-in for private documents. The user must understand what is sent, to which provider and for what purpose. Default to local processing or synthetic demo data.

## Medical boundary

This project is an educational/research software platform. It does not provide medical advice, diagnosis, seizure alerts for clinical use or treatment decisions. Medical interpretations require qualified clinical review.
