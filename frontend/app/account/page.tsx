'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Chrome, Github, Linkedin, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher'; created_at: string };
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
  const [csrfToken, setCsrfToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('Checking session…');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'register') {
      setRegistering(true);
    }
    const oauthError = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('oauth') : null;
    if (oauthError) setError('Social sign-in could not be completed. Please try again or use email and password.');

    async function loadProviders() {
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/providers'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json() as { providers?: Provider[] };
        if (active && Array.isArray(payload.providers)) setProviders(payload.providers);
      } catch { /* Email sign-in remains available if provider discovery is offline. */ }
    }

    async function loadSession() {
      if (!apiConfigured) {
        setNotice('Authentication API is not configured for this build.');
        return;
      }
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          if (active) setNotice('Sign in to continue, or create a new account.');
          return;
        }
        if (!response.ok) throw new Error(`Could not check the current session (HTTP ${response.status}).`);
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
        if (active) {
          setNotice('');
          setError(readableError(reason, 'Unable to reach the authentication service.'));
        }
      }
    }

    void loadProviders();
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
      if (isNewAccount) {
        const registration = await fetchWithTimeout(apiUrl('/auth/register'), {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        if (!registration.ok) {
          throw new Error(await responseError(registration, 'Registration failed. Please check your details and try again.'));
        }
      }

      const response = await fetchWithTimeout(apiUrl('/auth/login'), {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const message = await responseError(response, 'Sign in failed. Check your email and password.');
        throw new Error(isNewAccount
          ? `Your account may have been created, but sign-in failed: ${message} Switch to Sign in and try again.`
          : message);
      }

      const session = await response.json() as AuthResponse;
      const verification = await fetchWithTimeout(apiUrl('/auth/me'), {
        credentials: 'include', cache: 'no-store',
      });
      if (!verification.ok) {
        throw new Error('The API accepted your credentials, but this browser did not retain the session cookie. Check browser cookie settings and try again.');
      }
      setAccount(session.user);
      setCsrfToken(session.csrf_token);
      setPassword('');
      setNotice(isNewAccount ? 'Account created. Choose your workspace…' : 'Signed in. Opening your workspace…');
      router.replace(isNewAccount ? '/onboarding' : session.user.account_type === 'researcher' ? '/lab' : '/patient');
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
    return <Chrome size={16} />;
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
              {providers.map(provider => provider.configured ? (
                <a className="social-login" href={apiUrl(`/auth/oauth/${provider.id}`)} key={provider.id}>
                  {providerIcon(provider.id)}<span>{provider.label}</span>
                </a>
              ) : (
                <button className="social-login unavailable" type="button" key={provider.id} disabled title={`${provider.label} OAuth credentials are not configured on the backend.`}>
                  {providerIcon(provider.id)}<span>{provider.label}</span><small>Setup required</small>
                </button>
              ))}
            </div>
            <p className="social-note">Social sign-in is activated by the administrator with provider credentials. Provider secrets stay on the backend and are never placed in browser code.</p>
          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>

      <div className="medical-disclaimer"><ShieldCheck size={15} /> This is an educational research prototype, not a clinical system. Do not upload identifiable medical records or use it for diagnosis or treatment decisions.</div>
      <Link href="/" className="back-link">Return to overview</Link>
    </div>
  );
}
