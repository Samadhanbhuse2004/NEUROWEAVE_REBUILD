# Google, GitHub and LinkedIn sign-in setup

The Account page supports email/password authentication and three optional OAuth providers. A social provider is usable only after its own developer application is created and its credentials are stored on the backend. The web page cannot generate those credentials.

## 1. Confirm the application origin

The public origin currently used by the application is:

`https://neuroweave-rebuild.vercel.app`

The backend should use:

- `PUBLIC_APP_ORIGIN=https://neuroweave-rebuild.vercel.app`
- `CORS_ORIGINS=https://neuroweave-rebuild.vercel.app`
- `SESSION_COOKIE_SECURE=true`
- `SESSION_COOKIE_SAMESITE=none`

The auth proxy is hosted on the same public Vercel origin as the site. Provider callback URLs must match exactly, including path and HTTPS scheme.

## 2. Create provider applications

Create one application in the developer console for each provider you plan to enable. Complete its consent screen, allowed domains, scopes and verification requirements as requested by that provider.

| Provider | Backend variables | Exact callback URL |
|---|---|---|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback` |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/github/callback` |
| LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | `https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/linkedin/callback` |

For the provider console's allowed JavaScript origin / website field, use `https://neuroweave-rebuild.vercel.app` where that setting is applicable.

## 3. Add secrets to Render

Open the Render dashboard, select the FastAPI service (`neuroweave-api`), and add the two variables for the provider you created. For example, Google requires both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Save the changes and let the backend redeploy. Do not:
- add provider secrets to `NEXT_PUBLIC_*` variables;
- commit credentials to GitHub;
- paste credentials into a public issue, website form or chat;
- share one provider's secret with another provider.

The API's `GET /api/v1/auth/providers` endpoint returns only the provider-ready flag, missing variable names and callback URL. It never returns Client Secret values.

## 4. Verify from the Account page

1. Open Account after the backend deployment is complete.
2. Wait for provider status to finish checking.
3. An unconfigured provider button opens a help panel with missing variable names and its callback URL.
4. A configured provider becomes a **Continue** link.
5. Select it to begin the provider's authorization-code flow.
6. After successful authentication, a new account is directed to Patient / Researcher onboarding. Existing users are directed to their saved workspace.

If a configured provider redirects back with `oauth=failed`, check that the callback URL exactly matches, both credentials belong to the same OAuth application, the consent screen/scopes are enabled, the provider returns a verified email, and the Render deployment has restarted with the new values.

## 5. Email/password fallback

Email/password sign-in remains available even when no social provider is configured. New passwords must contain at least 12 characters. Registration creates the account and server-side session together; first-time users then choose Patient / Individual or Lab / Researcher.

## Database and privacy

OAuth identity links store the provider name, provider subject ID and verified email. Provider access tokens and Client Secrets are not stored in the application database. Keep the database private and use a durable PostgreSQL plan with backups before collecting any non-demo account data.

NEUROWEAVE remains an educational research prototype. Use synthetic or de-identified records only.
