'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { apiUrl, fetchWithTimeout } from '@/lib/api';
import styles from '@/app/home-auth.module.css';

type Session = { user: { email: string; account_type: 'patient' | 'researcher'; onboarding_completed: boolean }; csrf_token: string };

export function HomeAuthPanel() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'patient' | 'researcher'>('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('auth') === 'register') setMode('register');
    const switchMode = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'register' || detail === 'login') {
        setMode(detail);
        setError('');
        setMessage('');
      }
    };
    window.addEventListener('nw-auth-mode', switchMode);
    return () => window.removeEventListener('nw-auth-mode', switchMode);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetchWithTimeout(apiUrl(mode === 'register' ? '/auth/register' : '/auth/login'), {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      }, 20000);
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail || 'Could not complete account access.');
      const session = payload as Session;
      if (mode === 'register') {
        const savedRole = await fetchWithTimeout(apiUrl('/auth/account-type'), {
          method: 'PUT', credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf_token },
          body: JSON.stringify({ account_type: role }),
        }, 15000);
        const roleResult = await savedRole.json().catch(() => ({}));
        if (!savedRole.ok) throw new Error(roleResult.detail || 'Account created, but workspace selection could not be saved. Please sign in and finish setup.');
        router.push(role === 'researcher' ? '/lab' : '/patient');
        return;
      }
      const me = await fetchWithTimeout(apiUrl('/auth/me'), { credentials: 'include', cache: 'no-store' }, 12000);
      if (!me.ok) throw new Error('Sign-in succeeded but the secure session could not be verified. Please retry.');
      const user = await me.json() as Session['user'];
      router.push(!user.onboarding_completed ? '/onboarding' : user.account_type === 'researcher' ? '/lab' : '/patient');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reach the authentication service.');
    } finally { setBusy(false); }
  }

  return (
    <section className={styles.panel} id="account-access" aria-labelledby="home-auth-title">
      <div className={styles.copy}>
        <span className={styles.kicker}>ACCOUNT &amp; SECURITY</span>
        <h2 id="home-auth-title">Your research workspace starts here.</h2>
        <p>Sign in to continue, or create an account and choose Patient / Individual or Lab / Researcher. Your account and sessions are stored by the connected backend.</p>
        <div className={styles.points}><span>Secure password hashing</span><span>Private account session</span><span>Role-based workspace access</span></div>
      </div>
      <div className={styles.card}>
        <div className={styles.tabs} role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? styles.selected : ''} onClick={() => {setMode('login');setError('');setMessage('');}}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? styles.selected : ''} onClick={() => {setMode('register');setError('');setMessage('');}}>Create account</button>
        </div>
        <h3>{mode === 'login' ? 'Welcome back' : 'Create your NEUROWEAVE account'}</h3>
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="home-email">Email address</label>
          <input id="home-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
          <label htmlFor="home-password">Password</label>
          <input id="home-password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} required />
          {mode === 'register' && <>
            <label htmlFor="home-role">Choose your account workspace</label>
            <select id="home-role" value={role} onChange={e => setRole(e.target.value as 'patient' | 'researcher')}>
              <option value="patient">Patient / Individual</option>
              <option value="researcher">Lab / Researcher</option>
            </select>
            <small className={styles.hint}>Use at least 8 characters. Your workspace choice is saved to your account.</small>
          </>}
          <button className={styles.submit} type="submit" disabled={busy || (mode === 'register' && password.length < 8)}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in securely' : 'Create account'}</button>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {message && <p className={styles.message} role="status">{message}</p>}
        <div className={styles.links}><a href="/account#password-reset">Account settings</a><span>Password reset by OTP is not active yet.</span></div>
        <small className={styles.privacy}>Never share your password or upload identifiable patient records without appropriate consent and safeguards.</small>
      </div>
    </section>
  );
}
