'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher'; onboarding_completed: boolean; created_at: string };
type AuthResponse = { user: Account; csrf_token: string };

const apiConfigured = Boolean(apiUrl('/auth/me'));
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
  const [databaseStatus, setDatabaseStatus] = useState<'checking' | 'ready' | 'unavailable' | 'unknown'>('checking');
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
    if (oauthError) setError('Social sign-in could not be completed. Check the provider callback URL and backend credentials, then try again or use email and password.');

    async function loadSession() {
      if (!apiConfigured) {
        setNotice('Authentication API is not configured for this build.');
        return;
      }
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), {
          credentials: 'include', cache: 'no-store', signal: controller.signal,
        }, 60_000);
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

      } catch (reason) {
        if (active && !controller.signal.aborted) {
          setNotice('');
          setError(readableError(reason, 'Unable to reach the authentication service.'));
        }
      }
    }

    void fetchWithTimeout(apiUrl('/health'), {
      credentials: 'include', cache: 'no-store', signal: controller.signal,
    }, 12_000)
      .then(response => {
        if (!response.ok) throw new Error('Database health check failed.');
        return response.json() as Promise<{ status?: string; database?: string }>;
      })
      .then(health => {
        if (!active) return;
        setDatabaseStatus(health.database === 'unavailable' || health.status === 'degraded' ? 'unavailable' : 'ready');
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setDatabaseStatus('unknown');
      });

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
        60_000,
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
      }, 60_000);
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
      setCsrfToken('');
      setNotice('You have signed out.');
    } catch (reason) {
      setError(readableError(reason, 'Unable to reach the authentication service.'));
    } finally { setBusy(false); }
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
            <Link className="btn primary account-submit" href={account.account_type === 'researcher' ? '/lab' : '/patient'}>Continue to your workspace</Link>
            <button className="btn account-submit" type="button" onClick={logout} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </>
        ) : (
          <>
            <div className="account-state">{registering ? 'NEW ACCOUNT' : 'SECURE SESSION'}</div>
            <h2>{registering ? 'Create your account' : 'Sign in to NEUROWEAVE'}</h2>
            <p>{notice || (registering ? 'Create your credentials first. You will choose Patient or Researcher next.' : 'Use your email and password to sign in or create a secure account.')}</p>
            {databaseStatus === 'checking' && <p className="social-note">Checking account database availability…</p>}
            {databaseStatus === 'unavailable' && <p className="account-error" role="alert">The account database is currently unavailable. Sign-in and registration are paused to avoid failed requests. Please try again when the database connection recovers.</p>}

            <div className="account-tabs" role="tablist" aria-label="Account access options">
              <button type="button" role="tab" aria-selected={!registering} className={!registering ? 'selected' : ''} onClick={() => { setRegistering(false); setError(''); setNotice(''); setPassword(''); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={registering} className={registering ? 'selected' : ''} onClick={() => { setRegistering(true); setError(''); setNotice(''); setPassword(''); }}>Create account</button>
            </div>

            <form className="account-form" id="email-account-form" onSubmit={submit}>
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required />
              <label htmlFor="account-password">Password</label>
              <div className="password-wrap">
                <input id="account-password" type={showPassword ? 'text' : 'password'} autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 8 : undefined} value={password} onChange={event => setPassword(event.target.value)} required />
                <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {registering && <small>Use at least 8 characters. Workspace type is selected after account creation.</small>}
              <button className="btn primary account-submit" type="submit" disabled={busy || !apiConfigured || databaseStatus === 'unavailable' || (registering && password.length < 8)}>
                {busy ? 'Please wait…' : databaseStatus === 'unavailable' ? 'Database unavailable' : registering ? 'Register new account' : 'Sign in'}
              </button>
            </form>
            <div className="notice" role="note">
              <b>Email verification and password reset are not available yet.</b>
              Use an email address you can access and keep your password safe. Account recovery is not automated in this prototype. For non-sensitive account-access issues, see <Link href="/contact">Contact</Link>.
            </div>
            <p className="social-note"><Link href="/eeg?demo=1">Try the synthetic EEG demo without an account</Link></p>

          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>

      <div className="medical-disclaimer"><ShieldCheck size={15} /> This is an educational research prototype, not a clinical system. Do not upload identifiable medical records or use it for diagnosis or treatment decisions.</div>
      <Link href="/" className="back-link">Return to overview</Link>
    </div>
  );
}
