'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher'; created_at: string };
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
    return 'The backend is taking longer than expected to respond. It may be waking from idle. Wait a moment, then retry.';
  }
  if (reason instanceof TypeError) {
    return 'Cannot reach the API. Check your internet connection and confirm the backend is online. If this continues, the browser may be blocking cross-site requests.';
  }
  return reason instanceof Error ? reason.message : fallback;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [csrfToken, setCsrfToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [accountType, setAccountType] = useState<'patient' | 'researcher'>('patient');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('Checking session…');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadSession() {
      if (!apiConfigured) {
        setNotice('Authentication API is not configured for this build.');
        return;
      }

      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          if (active) setNotice('Sign in or create an account to continue.');
          return;
        }
        if (!response.ok) throw new Error(`Could not check the current session (HTTP ${response.status}).`);

        const currentAccount: Account = await response.json();
        const csrfResponse = await fetchWithTimeout(apiUrl('/auth/csrf'), {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!csrfResponse.ok) throw new Error(`Could not verify the current session (HTTP ${csrfResponse.status}).`);
        const csrfData: { csrf_token: string } = await csrfResponse.json();
        if (active) {
          setAccount(currentAccount);
          setCsrfToken(csrfData.csrf_token);
          setNotice('');
          setError('');
        }
      } catch (reason) {
        if (active) {
          setNotice('');
          setError(readableError(reason, 'Unable to reach the authentication service.'));
        }
      }
    }

    void loadSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiConfigured) return;
    setBusy(true);
    setError('');
    setNotice(registering ? 'Creating your account…' : 'Signing in…');

    try {
      if (registering) {
        const registration = await fetchWithTimeout(apiUrl('/auth/register'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, account_type: accountType }),
        });
        if (!registration.ok) {
          throw new Error(await responseError(registration, 'Registration failed. Please check your details and try again.'));
        }
      }

      const response = await fetchWithTimeout(apiUrl('/auth/login'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const message = await responseError(response, 'Sign in failed. Check your email and password.');
        throw new Error(registering
          ? `Your account may have been created, but sign-in failed: ${message} You can switch to Sign in and try again.`
          : message);
      }

      const session = await response.json() as AuthResponse;
      // Confirm the browser actually retained and sends the HTTP-only session
      // cookie. This catches third-party-cookie restrictions before redirecting.
      const verification = await fetchWithTimeout(apiUrl('/auth/me'), {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!verification.ok) {
        throw new Error('The API accepted your credentials, but this browser did not send back the session cookie. Cross-site cookie restrictions may be blocking sign-in. Try allowing third-party cookies for this site, or use a same-site deployment.');
      }

      setAccount(session.user);
      setCsrfToken(session.csrf_token);
      setPassword('');
      setNotice('Signed in. Opening your workspace…');
      router.replace(session.user.account_type === 'researcher' ? '/lab' : '/patient');
    } catch (reason) {
      setNotice('');
      setError(readableError(reason, 'Unable to reach the authentication service.'));
    } finally {
      setBusy(false);
    }
  }

  async function changeAccountType() {
    if (!apiConfigured || !account) return;
    const nextType = account.account_type === 'patient' ? 'researcher' : 'patient';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchWithTimeout(apiUrl('/auth/account-type'), {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ account_type: nextType }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not change account type.');
      setAccount(result as Account);
      setNotice('Account type updated. Opening the matching workspace…');
      router.replace(result.account_type === 'researcher' ? '/lab' : '/patient');
    } catch (reason) {
      setError(readableError(reason, 'Could not change account type.'));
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
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.detail || 'Sign out failed.');
      }
      setAccount(null);
      setCsrfToken('');
      setNotice('You have signed out.');
    } catch (reason) {
      setError(readableError(reason, 'Unable to reach the authentication service.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-page">
      <div className="eyebrow">ACCOUNT &amp; SECURITY</div>
      <h1 className="page-title">Welcome to NEUROWEAVE</h1>
      <p className="page-intro">
        Sign in or create an account to continue. Choose Patient / Individual or Lab / Researcher during registration.
        Protected workspaces require a valid backend session.
      </p>

      <section className="account-card">
        {account ? (
          <>
            <div className="account-state">SIGNED IN</div>
            <h2>{account.email}</h2>
            <p>Your account type is <b>{account.account_type === 'researcher' ? 'Researcher' : 'Patient / Individual'}</b>. Your browser has an HTTP-only session cookie that can be revoked here.</p>
            {account.account_type === 'researcher' && <Link className="back-link" href="/lab">Open Lab &amp; Research Workspace →</Link>}
            <Link className="btn primary account-submit" href={account.account_type === "researcher" ? "/lab" : "/patient"}>Continue to your workspace</Link>
            <button className="account-toggle" type="button" onClick={changeAccountType} disabled={busy}>
              Switch to {account.account_type === 'patient' ? 'Lab / Researcher' : 'Patient / Individual'} account
            </button>
            <button className="btn account-submit" type="button" onClick={logout} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </>
        ) : (
          <>
            <div className="account-state">{registering ? 'NEW ACCOUNT' : 'SECURE SESSION'}</div>
            <h2>{registering ? 'Create your account' : 'Sign in to NEUROWEAVE'}</h2>
            <p>{notice || 'Use your account credentials to start a backend session.'}</p>
            <form className="account-form" onSubmit={submit}>
              <label htmlFor="account-email">Email</label>
              <input
                id="account-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                required
              />
              {registering && (
                <>
                  <label htmlFor="account-type">Choose your workspace</label>
                  <select
                    id="account-type"
                    value={accountType}
                    onChange={event => setAccountType(event.target.value as 'patient' | 'researcher')}
                  >
                    <option value="patient">Patient / Individual</option>
                    <option value="researcher">Lab / Researcher</option>
                  </select>
                  <small>You can create a Patient account for personal records or a Researcher account for lab and team tools.</small>
                </>
              )}
              <label htmlFor="account-password">Password</label>
              <input
                id="account-password"
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 12 : undefined}
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
              />
              {registering && <small>Use at least 12 characters.</small>}
              <button className="btn primary account-submit" type="submit" disabled={busy || !apiConfigured}>
                {busy ? 'Working…' : registering ? 'Create account & sign in' : 'Sign in'}
              </button>
            </form>
            <div className="medical-disclaimer" style={{ marginTop: 16 }}>
              Google / GitHub sign-in is not enabled yet. It requires OAuth application credentials and verified callback URLs; no fake social-login buttons are shown.
            </div>
            <button
              className="account-toggle"
              type="button"
              aria-expanded={registering}
              onClick={() => { setRegistering(value => !value); setError(''); setNotice(''); setPassword(''); }}
            >
              {registering ? 'Already have an account? Sign in' : 'New here? Create a Patient or Researcher account'}
            </button>
          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>

      <div className="medical-disclaimer">
        This educational prototype is not a clinical system. Do not upload identifiable patient records or use it for diagnosis or treatment decisions.
      </div>
      <Link href="/" className="back-link">Return to overview</Link>
    </div>
  );
}
