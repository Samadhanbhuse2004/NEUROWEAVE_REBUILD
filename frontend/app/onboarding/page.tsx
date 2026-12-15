'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, BrainCircuit, ShieldCheck } from 'lucide-react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { id: number; email: string; account_type: 'patient' | 'researcher' };

export default function OnboardingPage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [selected, setSelected] = useState<'patient' | 'researcher'>('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), { credentials: 'include', cache: 'no-store' });
        if (response.status === 401 || response.status === 403) {
          router.replace('/account');
          return;
        }
        if (!response.ok) throw new Error('Could not verify your account. Please retry.');
        const current = await response.json() as Account;
        if (active) {
          setAccount(current);
          setSelected(current.account_type);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load your account.');
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function continueToWorkspace() {
    if (!account || busy) return;
    setBusy(true);
    setError('');
    try {
      const csrfResponse = await fetchWithTimeout(apiUrl('/auth/csrf'), { credentials: 'include', cache: 'no-store' });
      if (!csrfResponse.ok) throw new Error('Your session expired. Please sign in again.');
      const csrf = await csrfResponse.json() as { csrf_token: string };
      const response = await fetchWithTimeout(apiUrl('/auth/account-type'), {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.csrf_token },
        body: JSON.stringify({ account_type: selected }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not save your workspace choice.');
      router.replace(result.account_type === 'researcher' ? '/lab' : '/patient');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save your workspace choice.');
    } finally { setBusy(false); }
  }

  return (
    <div className="onboarding-page">
      <span className="eyebrow">NEUROWEAVE / FIRST-TIME SETUP</span>
      <h1 className="page-title">Choose your workspace</h1>
      <p className="page-intro">Your account is ready. Select the workspace that matches how you plan to use NEUROWEAVE. This choice controls which protected tools appear in your navigation.</p>
      {loading ? <section className="account-card">Checking your secure session…</section> : (
        <section className="onboarding-card">
          <div className="account-state">ACCOUNT VERIFIED</div>
          <p className="onboarding-email">{account?.email}</p>
          <div className="workspace-choice-grid">
            <button type="button" className={`workspace-choice ${selected === 'patient' ? 'active' : ''}`} onClick={() => setSelected('patient')} disabled={busy}>
              <span className="choice-icon"><Activity size={20} /></span>
              <b>Patient / Individual</b>
              <span>Organise your own health records, understand general terminology and prepare questions for your clinician.</span>
              <small>Personal workspace</small>
            </button>
            <button type="button" className={`workspace-choice ${selected === 'researcher' ? 'active' : ''}`} onClick={() => setSelected('researcher')} disabled={busy}>
              <span className="choice-icon"><BrainCircuit size={20} /></span>
              <b>Lab / Researcher</b>
              <span>Explore de-identified EEG datasets, signal-processing research workflows, analysis and lab collaboration.</span>
              <small>Research workspace</small>
            </button>
          </div>
          <button type="button" className="btn primary onboarding-submit" onClick={continueToWorkspace} disabled={!account || busy}>
            {busy ? 'Saving workspace…' : 'Continue to NEUROWEAVE'}
          </button>
          {error && <p className="account-error" role="alert">{error}</p>}
          <p className="onboarding-privacy"><ShieldCheck size={14} /> Your selection is saved to your account. Research tools must use synthetic or properly de-identified data.</p>
        </section>
      )}
    </div>
  );
}
