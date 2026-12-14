# Google sign-in and AI Assistant setup

This guide configures the existing NEUROWEAVE OAuth and AI endpoints. It does not create provider credentials or deploy secrets automatically.

## 1. Enable Google sign-in

### Create a Google OAuth Web Client

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Select or create a project for NEUROWEAVE.
3. Open Google Auth Platform / OAuth consent configuration. Set the app name, support email and developer contact email.
4. Choose the audience appropriate for your rollout. While the consent screen is in Testing, add the Google accounts that are allowed to test the application.
5. Create an OAuth Client ID with application type **Web application**.
6. Add this Authorized JavaScript origin:

   https://neuroweave-rebuild.vercel.app

7. Add this exact Authorized redirect URI (including the full path):

   https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback

8. Save the client and copy its Client ID and Client Secret.

NEUROWEAVE requests the basic OpenID Connect scopes: openid, email and profile. Do not add broader scopes unless a separately reviewed feature requires them.

### Add credentials to Render

Open the existing NEUROWEAVE FastAPI service in Render → Environment and add:

| Variable | Value |
|---|---|
| GOOGLE_CLIENT_ID | Client ID from Google Cloud |
| GOOGLE_CLIENT_SECRET | Client Secret from Google Cloud |
| PUBLIC_APP_ORIGIN | https://neuroweave-rebuild.vercel.app |
| SESSION_COOKIE_SECURE | true |
| SESSION_COOKIE_SAMESITE | lax |

Keep the existing strong JWT_SECRET, production database URL and CORS configuration. Do not overwrite them with placeholders. Do not add the Google Client Secret to Vercel frontend variables, GitHub Actions, source code or chat messages.

The Vercel API proxy must point to the actual Render API service origin using the server-only NEUROWEAVE_API_ORIGIN setting. The current repository fallback is https://neuroweave-api-vive.onrender.com; check the Render service's actual public URL before changing or relying on this fallback.

Save the Render environment changes and allow the API service to redeploy.

### Verify Google provider setup

Open:

https://neuroweave-rebuild.vercel.app/api/v1/auth/providers

The JSON provider list should report google with configured: true. This confirms that both backend credential values are present; it does not prove that Google's client configuration or callback will accept a login.

Then open the Account page and select Google. A new Google identity should be sent to /onboarding; an existing linked identity should be sent to its saved workspace.

If Google returns a redirect URI mismatch, compare the URI in Google Cloud character-for-character with the exact callback above. If it reports an app-testing restriction, add the Google account as an allowed test user or complete the required publishing/verification steps in Google Cloud.

## 2. Configure the AI Assistant

The Assistant uses an OpenAI-compatible Chat Completions endpoint when both of these server-side variables are present:

| Variable | Example |
|---|---|
| AI_API_BASE_URL | https://api.openai.com/v1 |
| AI_API_KEY | Your provider API key |
| AI_MODEL | A model name enabled for your account |

The backend appends /chat/completions to AI_API_BASE_URL. Use the API base URL ending in /v1, not the full completion route.

Alternatively, configure a trusted private Ollama endpoint:

- OLLAMA_BASE_URL
- OLLAMA_MODEL
- OLLAMA_TIMEOUT_SECONDS (the Assistant caps an individual request at 45 seconds to fit the current Vercel API proxy timeout)

The OpenAI-compatible provider takes priority when its settings are complete. If only one of AI_API_BASE_URL or AI_API_KEY is present, the Assistant reports an incomplete configuration rather than silently falling back.

Add provider values to Render → Environment, save and redeploy. Keep all API keys out of GitHub and browser code. Review the provider's data-handling, privacy and retention terms before enabling it.

After signing in, open:

https://neuroweave-rebuild.vercel.app/api/v1/assistant/status

The authenticated response reports only the provider configuration state and model name; it never returns an API key or secret. It does not perform a live provider health check. A real message is needed to verify that the service can generate a response.

## 3. Per-message AI consent

The Assistant saves chat history to the signed-in account's database. When the user selects **Allow AI to generate a reply for this message**, the current message and up to 12 previous user/assistant messages may be sent to the configured provider. The chat text is not automatically sent to the model when consent is unchecked.

Do not enter names, addresses, identity numbers or identifiable medical records. Use synthetic or de-identified material for demonstrations. Patient Assistant responses are general education only, not diagnosis, prognosis or treatment advice.

## Troubleshooting

- **Google button says Setup required:** one or both Google credentials are missing in Render, or the provider status endpoint could not be reached. Use the Account page's retry control and check /api/v1/auth/providers.
- **Google redirect URI mismatch:** verify the exact Vercel callback URL in Google Cloud.
- **Returns to Account with oauth=failed:** check client credentials, the consent-screen test-user list, registered redirect URI, Render logs and that the Vercel proxy points to the correct Render service.
- **AI provider says Not configured:** add both AI_API_BASE_URL and AI_API_KEY, or configure Ollama in Render.
- **AI provider says Setup incomplete:** both OpenAI-compatible settings are required when that provider is selected.
- **AI provider is configured but unavailable:** inspect the Render API logs, provider availability, API key permissions, model access and provider billing/quota. A configured status is not a health check.
- **The message is saved but no AI reply appears:** check whether per-message AI consent was selected and inspect the returned model status.

These instructions configure sign-in and educational chat only. They do not make NEUROWEAVE a clinical system or permit patient-specific diagnosis.
