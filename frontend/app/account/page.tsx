'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Github, Linkedin, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher'; onboarding_completed: boolean; created_at: string };
type AuthResponse = { user: Account; csrf_token: string };
type Provider = { id: 'google' | 'github' | 'linkedin'; label: string; configured: boolean };
type Connection = { provider: string; email: string | null; created_at: string };

const apiConfigured = Boolean(apiUrl('/auth/me'));
const defaultProviders: Provider[] = [
  { id: 'google', label: 'Google', configured: false },
  { id: 'github', label: 'GitHub', configured: false },
  { id: 'linkedin', label: 'LinkedIn', configured: false },
];

async function responseError(response: Response, fallback: string): Promise<string> {
  try {
    const payload = await response.json();
    return typeof payload.detail === 'string' ? payload.detail : fallback;
  } catch {
    return fallback;
  }
}

function readableError(reason: unknown, fallback: string): string {
  if (reason instanceof Error && reason.name === 'TimeoutError') {
    return 'The backend is taking longer than expected to respond. It may be waking from idle. Please retry.';
  }
  if (reason instanceof TypeError) {
    return 'Cannot reach the API. Check your internet connection and confirm the backend is online.';
  }
  return reason instanceof Error ? reason.message : fallback;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [providers, setProviders] = useState<Provider[]>(defaultProviders);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersError, setProvidersError] = useState('');
  const [csrfToken, setCsrfToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('Checking session…');
  const [error, setError] = useState('');

  async function refreshProviders(signal?: AbortSignal) {
    setProvidersLoading(true);
    setProvidersError('');
    try {
      const response = await fetchWithTimeout(apiUrl('/auth/providers'), {
        credentials: 'include',
        cache: 'no-store',
        signal,
      }, 12_000);
      if (!response.ok) {
        throw new Error(await responseError(response, 'Could not check social sign-in setup.'));
      }
      const payload = await response.json() as { providers?: Provider[] };
      if (!Array.isArray(payload.providers)) {
        throw new Error('The authentication service returned an invalid provider list.');
      }
      if (!signal?.aborted) setProviders(payload.providers);
    } catch (reason) {
      if (!signal?.aborted) {
        setProvidersError(readableError(reason, 'Could not check Google/GitHub/LinkedIn sign-in setup.'));
      }
    } finally {
      if (!signal?.aborted) setProvidersLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'register') {
      setRegistering(true);
    }
    const oauthError = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('oauth') : null;
    if (oauthError) setError('Social sign-in could not be completed. Check the provider callback URL and backend credentials, then try again or use email and password.');

    async function loadSession() {
      if (!apiConfigured) {
        setNotice('Authentication API is not configured for this build.');
        return;
      }
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        }, 12_000);
        if (response.status === 401 || response.status === 403) {
          if (active) setNotice('Sign in to continue, or create a new account.');
          return;
        }
        if (!response.ok) throw new Error('Could not check the current session (HTTP ' + response.status + ').');
        const currentAccount: Account = await response.json();
        const csrfResponse = await fetchWithTimeout(apiUrl('/auth/csrf'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        });
        if (!csrfResponse.ok) throw new Error('Could not verify the current session.');
        const csrfData: { csrf_token: string } = await csrfResponse.json();
        if (!active) return;
        setAccount(currentAccount);
        setCsrfToken(csrfData.csrf_token);
        setNotice('');
        setError('');
        const linksResponse = await fetchWithTimeout(apiUrl('/auth/connections'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        });
        if (linksResponse.ok) {
          const links = await linksResponse.json() as { connections?: Connection[] };
          if (active) setConnections(links.connections || []);
        }
      } catch (reason) {
        if (active && !controller.signal.aborted) {
          setNotice('');
          setError(readableError(reason, 'Unable to reach the authentication service.'));
        }
      }
    }

    void refreshProviders(controller.signal);
    void loadSession();
    return () => { active = false; controller.abort(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiConfigured) return;
    setBusy(true);
    setError('');
    setNotice(registering ? 'Creating your account…' : 'Signing in…');
    try {
      const isNewAccount = registering;
      const response = await fetchWithTimeout(
        apiUrl(isNewAccount ? '/auth/register' : '/auth/login'),
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        },
        20_000,
      );
      if (!response.ok) {
        throw new Error(await responseError(
          response,
          isNewAccount
            ? 'Registration failed. Check your details and try again.'
            : 'Sign in failed. Check your email and password.',
        ));
      }

      // Registration now creates the database user and secure session in one
      // backend transaction/response. There is no second login request to race.
      const session = await response.json() as AuthResponse;
      if (!session.csrf_token || !session.user) {
        throw new Error('The authentication service returned an incomplete session. Please retry.');
      }
      const verification = await fetchWithTimeout(apiUrl('/auth/me'), {
        credentials: 'include', cache: 'no-store',
      }, 12_000);
      if (!verification.ok) {
        throw new Error('Your credentials were accepted, but this browser did not retain the secure session cookie. Allow site cookies and try again.');
      }
      const verifiedUser = await verification.json() as Account;
      setAccount(verifiedUser);
      setCsrfToken(session.csrf_token);
      setPassword('');
      setNotice(!verifiedUser.onboarding_completed ? 'Account secured. Choose your workspace…' : 'Signed in. Opening your workspace…');
      router.replace(!verifiedUser.onboarding_completed ? '/onboarding' : verifiedUser.account_type === 'researcher' ? '/lab' : '/patient');
    } catch (reason) {
      setNotice('');
      setError(readableError(reason, 'Unable to complete account access.'));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!apiConfigured) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetchWithTimeout(apiUrl('/auth/logout'), {
        method: 'POST', credentials: 'include',
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!response.ok) throw new Error(await responseError(response, 'Sign out failed.'));
      setAccount(null);
      setConnections([]);
      setCsrfToken('');
      setNotice('You have signed out.');
    } catch (reason) {
      setError(readableError(reason, 'Unable to reach the authentication service.'));
    } finally { setBusy(false); }
  }

  function providerIcon(provider: Provider['id']) {
    if (provider === 'github') return <Github size={16} />;
    if (provider === 'linkedin') return <Linkedin size={16} />;
    return (
      <svg className="social-google-mark" viewBox="0 0 48 48" role="img" aria-label="Google">
        <path fill="#4285F4" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#34A853" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6c4.51-4.17 7.07-10.3 7.07-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.75-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19z" />
        <path fill="#EA4335" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    );
  }

  return (
    <div className="account-page">
      <div className="eyebrow">ACCOUNT &amp; SECURITY</div>
      <h1 className="page-title">Welcome to NEUROWEAVE</h1>
      <p className="page-intro">Secure access for personal health-record organisation and neuroscience research. New accounts choose Patient or Researcher after registration.</p>

      <section className="account-card">
        {account ? (
          <>
            <div className="account-state">SIGNED IN · SECURE SESSION</div>
            <h2>{account.email}</h2>
            <p>Your current workspace is <b>{account.account_type === 'researcher' ? 'Lab / Researcher' : 'Patient / Individual'}</b>.</p>
            <div className="account-connections">
              <b>Connected sign-in providers</b>
              {connections.length ? connections.map(item => (
                <span key={item.provider} className="account-connection">{item.provider} {item.email ? `· ${item.email}` : ''}</span>
              )) : <small>No social sign-in provider is linked to this account yet.</small>}
            </div>
            <Link className="btn primary account-submit" href={account.account_type === 'researcher' ? '/lab' : '/patient'}>Continue to your workspace</Link>
            <Link className="account-toggle" href="/onboarding">Review workspace choice</Link>
            <button className="btn account-submit" type="button" onClick={logout} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </>
        ) : (
          <>
            <div className="account-state">{registering ? 'NEW ACCOUNT' : 'SECURE SESSION'}</div>
            <h2>{registering ? 'Create your account' : 'Sign in to NEUROWEAVE'}</h2>
            <p>{notice || (registering ? 'Create your credentials first. You will choose Patient or Researcher next.' : 'Use your email and password, or continue with a connected provider.')}</p>

            <div className="account-tabs" role="tablist" aria-label="Account access options">
              <button type="button" role="tab" aria-selected={!registering} className={!registering ? 'selected' : ''} onClick={() => { setRegistering(false); setError(''); setNotice(''); setPassword(''); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={registering} className={registering ? 'selected' : ''} onClick={() => { setRegistering(true); setError(''); setNotice(''); setPassword(''); }}>Create account</button>
            </div>

            <form className="account-form" onSubmit={submit}>
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required />
              <label htmlFor="account-password">Password</label>
              <div className="password-wrap">
                <input id="account-password" type={showPassword ? 'text' : 'password'} autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 12 : undefined} value={password} onChange={event => setPassword(event.target.value)} required />
                <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {registering && <small>Use at least 12 characters. Workspace type is selected after account creation.</small>}
              <button className="btn primary account-submit" type="submit" disabled={busy || !apiConfigured || (registering && password.length < 12)}>
                {busy ? 'Please wait…' : registering ? 'Register new account' : 'Sign in'}
              </button>
            </form>

            <div className="social-divider"><span>OR CONTINUE WITH</span></div>
            <div className="social-login-grid">
              {providers.map(provider => providersLoading ? (
                <button className="social-login unavailable" type="button" key={provider.id} disabled>
                  {providerIcon(provider.id)}<span>{provider.label}</span><small>Checking…</small>
                </button>
              ) : provider.configured ? (
                <a
                  className={'social-login' + (provider.id === 'google' ? ' social-google' : '')}
                  href={apiUrl('/auth/oauth/' + provider.id)}
                  key={provider.id}
                  aria-label={'Continue with ' + provider.label}
                >
                  {providerIcon(provider.id)}<span>{provider.label}</span><small>Continue</small>
                </a>
              ) : (
                <button
                  className="social-login unavailable"
                  type="button"
                  key={provider.id}
                  disabled
                  title={provider.label + ' OAuth Client ID and Client Secret must be configured on the backend.'}
                >
                  {providerIcon(provider.id)}<span>{provider.label}</span><small>Setup required</small>
                </button>
              ))}
            </div>
            {providersError ? (
              <p className="social-note social-provider-error" role="alert">
                {providersError} Email and password sign-in remain available.
                <button type="button" onClick={() => void refreshProviders()}>Retry provider check</button>
              </p>
            ) : !providersLoading && providers.every(provider => !provider.configured) ? (
              <p className="social-note">
                Google sign-in needs a Google OAuth Web Client ID and Client Secret in the backend environment.
                Register this exact redirect URI in Google Cloud: <code>https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback</code>.
                Never put provider secrets in frontend code.
              </p>
            ) : (
              <p className="social-note">Continue with Google, GitHub or LinkedIn. Provider credentials stay on the backend and are never placed in browser code.</p>
            )}
          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>

      <div className="medical-disclaimer"><ShieldCheck size={15} /> This is an educational research prototype, not a clinical system. Do not upload identifiable medical records or use it for diagnosis or treatment decisions.</div>
      <Link href="/" className="back-link">Return to overview</Link>
    </div>
  );
}
