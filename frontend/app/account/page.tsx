'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher'; created_at: string };
type AuthResponse = { user: Account; csrf_token: string };

const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '');

export default function AccountPage() {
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

    async function loadSession() {
      if (!apiBase) {
        setNotice('Authentication API is not configured for this build.');
        return;
      }

      try {
        const response = await fetch(`${apiBase}/auth/me`, {
          credentials: 'include',
        });
        if (response.status === 401) {
          if (active) setNotice('Sign in to create an authenticated API session.');
          return;
        }
        if (!response.ok) throw new Error('Could not check the current session.');

        const currentAccount: Account = await response.json();
        const csrfResponse = await fetch(`${apiBase}/auth/csrf`, {
          credentials: 'include',
        });
        if (!csrfResponse.ok) throw new Error('Could not verify the current session.');
        const csrfData: { csrf_token: string } = await csrfResponse.json();
        if (active) {
          setAccount(currentAccount);
          setCsrfToken(csrfData.csrf_token);
          setNotice('');
        }
      } catch (reason) {
        if (active) {
          setNotice('');
          setError(reason instanceof Error ? reason.message : 'Unable to reach the authentication service.');
        }
      }
    }

    void loadSession();
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiBase) return;
    setBusy(true);
    setError('');

    try {
      if (registering) {
        const registration = await fetch(`${apiBase}/auth/register`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, account_type: accountType }),
        });
        if (!registration.ok) {
          const result = await registration.json();
          throw new Error(result.detail || 'Registration failed.');
        }
      }

      const response = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Sign in failed.');

      const session = result as AuthResponse;
      setAccount(session.user);
      setCsrfToken(session.csrf_token);
      setPassword('');
      setNotice('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reach the authentication service.');
    } finally {
      setBusy(false);
    }
  }


  async function changeAccountType() {
    if (!apiBase || !account) return;
    const nextType = account.account_type === 'patient' ? 'researcher' : 'patient';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`${apiBase}/auth/account-type`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ account_type: nextType }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not change account type.');
      setAccount(result as Account);
      setNotice('Account type updated. Existing lab memberships must be left before changing it again.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change account type.');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!apiBase) return;
    setBusy(true);
    setError('');

    try {
      const response = await fetch(`${apiBase}/auth/logout`, {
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
      setError(reason instanceof Error ? reason.message : 'Unable to reach the authentication service.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-page">
      <div className="eyebrow">ACCOUNT & SECURITY</div>
      <h1 className="page-title">Authentication</h1>
      <p className="page-intro">
        Create an account or sign in to establish a revocable backend session.
        The research interface remains a public synthetic demo; protected API
        resources enforce authentication server-side.
      </p>

      <section className="account-card">
        {account ? (
          <>
            <div className="account-state">SIGNED IN</div>
            <h2>{account.email}</h2>
            <p>Your account type is <b>{account.account_type === 'researcher' ? 'Researcher' : 'Patient / Individual'}</b>. Your browser has an HTTP-only session cookie that can be revoked here.</p>
            {account.account_type === 'researcher' && <Link className="back-link" href="/lab">Open Lab &amp; Research Workspace →</Link>}
            <button className="account-toggle" type="button" onClick={changeAccountType} disabled={busy}>
              Switch to {account.account_type === 'patient' ? 'Lab / Researcher' : 'Patient / Individual'} account
            </button>
            <button className="btn primary account-submit" type="button" onClick={logout} disabled={busy}>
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
                  <label htmlFor="account-type">Account type</label>
                  <select
                    id="account-type"
                    value={accountType}
                    onChange={event => setAccountType(event.target.value as 'patient' | 'researcher')}
                  >
                    <option value="patient">Patient / Individual</option>
                    <option value="researcher">Lab / Researcher</option>
                  </select>
                  <small>Researcher accounts can create lab workspaces and manage registered team members.</small>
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
              <button className="btn primary account-submit" type="submit" disabled={busy || !apiBase}>
                {busy ? 'Working…' : registering ? 'Create account' : 'Sign in'}
              </button>
            </form>
            <button
              className="account-toggle"
              type="button"
              onClick={() => { setRegistering(value => !value); setError(''); }}
            >
              {registering ? 'Already registered? Sign in' : 'Need an account? Register'}
            </button>
          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>

      <div className="medical-disclaimer">
        This educational prototype is not a clinical system. Authentication does
        not make the demo suitable for real patient data.
      </div>
      <Link href="/" className="back-link">Return to workspace</Link>
    </div>
  );
}
