# NEUROWEAVE account, workspace and AI setup

## First-visit flow

1. Visitors can read the animated overview and open the Account page.
2. Email registration creates a user and a first-party server session in one API response.
3. Google, GitHub or LinkedIn can be used only when that provider has server-side credentials configured.
4. Every newly registered account has `onboarding_completed=false`. The account must choose Patient / Individual or Lab / Researcher.
5. The selected role is saved on the user record and `onboarding_completed` becomes true.
6. The frontend gate and backend API dependencies both check access. Patient accounts cannot call the EEG, MRI or Blood research processing endpoints; Researcher accounts can. Assistant and owner-scoped Vault features remain available to both roles.

The backend Docker image runs `alembic upgrade head` before starting FastAPI, including the onboarding migration. Existing accounts are marked as already onboarded by the migration so their current workspace choice is preserved.

## Required Render environment

Keep these settings server-side. Never add OAuth or model secrets to `NEXT_PUBLIC_*` variables or frontend source.

| Variable | Purpose |
|---|---|
| `PUBLIC_APP_ORIGIN` | `https://neuroweave-rebuild.vercel.app` |
| `CORS_ORIGINS` | `https://neuroweave-rebuild.vercel.app` |
| `SESSION_COOKIE_SECURE` | `true` |
| `SESSION_COOKIE_SAMESITE` | `none` |
| `DATABASE_URL` | Durable PostgreSQL connection string |
| `JWT_SECRET` | Secure random secret, at least 32 characters |

## Social sign-in providers

Configure both values for a provider before its button becomes active:

- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; callback URI: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback`.
- GitHub: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`; callback URI: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/github/callback`.
- LinkedIn: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`; callback URI: `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/linkedin/callback`.

Also register `https://neuroweave-rebuild.vercel.app` as the allowed web origin where the provider console requests it. Provider app verification, consent screens and scopes must be completed in the provider's own developer console.

## Live AI replies

The AI Assistant is role-aware and saves each account's conversation in PostgreSQL. To generate model replies, configure one supported server-side provider:

| Variable | Example / purpose |
|---|---|
| `AI_API_BASE_URL` | `https://api.openai.com/v1` or compatible API base URL |
| `AI_API_KEY` | Secret API key stored only on Render |
| `AI_MODEL` | Model name supported by that provider |

Alternatively configure a private, network-reachable Ollama service using `OLLAMA_BASE_URL` and `OLLAMA_MODEL`. A local laptop address such as `localhost` is not reachable from Render.

The conversation-level consent toggle is off by default. After a user enables it, new messages and up to 12 previous messages may be sent to the configured provider. Turning it off stops further model requests. Messages remain saved in the user's account either way. Provider privacy, retention and billing terms still apply.

## Database and privacy notes

- User passwords are stored as Argon2id hashes; session secrets are stored as hashes.
- OAuth provider subject IDs and verified email addresses are stored. Provider access tokens are not persisted.
- Assistant conversations are scoped by user ID and deleted by the authenticated user's own history-clear action.
- Vault file records are owner-scoped. Keep `ENABLE_UPLOADS=false` until persistent private storage, backups, access review and retention controls are in place.
- The free Render database in the included Blueprint is for prototype deployment. Use a durable PostgreSQL plan with backups for a long-running demonstration or any real account data.
- This remains an educational research prototype, not a clinical system. Do not upload identifiable health records or use model output for diagnosis or treatment.
