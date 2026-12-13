'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';
import styles from './auth-gate.module.css';

type Account = { account_type: 'patient' | 'researcher' };

/** The API remains authoritative; this gate only controls first-visit navigation. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  const isLanding = normalizedPath === '/';
  const [showWelcome, setShowWelcome] = useState(isLanding);

  useEffect(() => {
    if (normalizedPath === '/account') {
      setShowWelcome(false);
      return;
    }

    // Keep the project overview pages publicly readable, as in the original
    // app. Only personal/research workspaces require an authenticated session.
    const isPublicRoute = ['/', '/team', '/workspaces'].includes(normalizedPath);
    if (isPublicRoute && !isLanding) {
      setShowWelcome(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function checkSession() {
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        }, 75_000);

        if (!active) return;
        if (response.status === 401 || response.status === 403) {
          if (isLanding) setShowWelcome(true);
          else router.replace('/account');
          return;
        }
        if (!response.ok) {
          if (isLanding) setShowWelcome(true);
          return;
        }

        const account = await response.json() as Account;
        setShowWelcome(false);
        const patientOnly = normalizedPath === '/patient';
        const researcherOnly = normalizedPath === '/lab' || normalizedPath === '/models';
        if (account.account_type === 'patient' && researcherOnly) {
          router.replace('/patient');
        } else if (account.account_type === 'researcher' && patientOnly) {
          router.replace('/lab');
        }
      } catch {
        // Keep the landing animation visible during a backend cold start.
        if (active && isLanding) setShowWelcome(true);
      }
    }

    void checkSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isLanding, normalizedPath, pathname, router]);

  return (
    <>
      {children}
      {isLanding && showWelcome && (
        <div className={styles.overlay} role="presentation">
          <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
            <span className={styles.kicker}>NEUROSCIENCE · DATA · RESEARCH</span>
            <div className={styles.mark} aria-hidden="true">NW</div>
            <h2 id="welcome-title">Welcome to NEUROWEAVE</h2>
            <p>Sign in to continue, or create a new account. After registration, you will choose Patient / Individual or Lab / Researcher.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/account">Sign in</Link>
              <Link className={styles.secondary} href="/account?mode=register">Create account</Link>
            </div>
            <small>Educational research prototype · Not a medical device</small>
          </section>
        </div>
      )}
    </>
  );
}
