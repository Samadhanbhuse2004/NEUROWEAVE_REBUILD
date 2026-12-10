# Security and privacy baseline

## Public/private split
- Public pages may show code, documentation, synthetic datasets and anonymized research outputs.
- Personal medical documents must never be committed to Git or served from the public frontend.
- Production uploads must use private object storage, short-lived authorized download URLs and per-user ownership checks.

## Before enabling real accounts or medical uploads
- Implement verified authentication, secure session cookies, CSRF protection and rate limiting.
- Add database-level user ownership checks to every report, event and file query.
- Encrypt transport (TLS) and storage; manage keys outside source control.
- Add consent records, audit logs, deletion/export workflows, retention policy and backups.
- Scan uploads, validate file signatures (not just extensions), limit decompression and parse in isolated workers.
- Add access-control tests and security review before deployment.

## Current API warning
The `/api/v1/uploads` route is a development staging endpoint. It has no authentication or user ownership enforcement and must not be exposed publicly or used for real medical records. Disable it or protect it before deployment.
