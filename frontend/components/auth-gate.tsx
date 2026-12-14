'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';
import styles from './auth-gate.module.css';

type Account = {
  account_type: 'patient' | 'researcher';
  onboarding_completed: boolean;
};

function routeFor(account: Account): string {
  return account.account_type === 'researcher' ? '/lab' : '/patient';
}

function requiredWorkspace(path: string): 'patient' | 'researcher' | null {
  if (path === '/patient' || path.startsWith('/patient/')) return 'patient';
  const researcherPaths = ['/lab', '/eeg', '/mri', '/blood', '/research', '/models'];
  return researcherPaths.some(prefix => path === prefix || path.startsWith(prefix + '/'))
    ? 'researcher'
    : null;
}

/**
 * Client-side navigation gate for the prototype UI.
 * The API still enforces authentication and research-role permissions independently.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  const isLanding = normalizedPath === '/';
  const isAccount = normalizedPath === '/account';
  const isPublic = isLanding || normalizedPath === '/team';

  const [showWelcome, setShowWelcome] = useState(isLanding);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    if (isAccount) {
      setShowWelcome(false);
      return () => controller.abort();
    }

    if (normalizedPath === '/team') {
      setShowWelcome(false);
      return () => controller.abort();
    }

    async function checkAccess() {
      try {
        const response = await fetchWithTimeout(
          apiUrl('/auth/me'),
          { credentials: 'include', cache: 'no-store', signal: controller.signal },
          15_000,
        );

        if (!active) return;

        if (response.status === 401 || response.status === 403) {
          if (isLanding) {
            setShowWelcome(true);
          } else {
            router.replace('/account');
          }
          return;
        }

        if (!response.ok) {
          if (isLanding) setShowWelcome(true);
          return;
        }

        const account = await response.json() as Account;
        if (!active) return;

        if (isLanding) setShowWelcome(false);

        if (!account.onboarding_completed) {
          if (normalizedPath !== '/onboarding') router.replace('/onboarding');
          return;
        }

        if (normalizedPath === '/onboarding') {
          router.replace(routeFor(account));
          return;
        }

        const required = requiredWorkspace(normalizedPath);
        if (required && required !== account.account_type) {
          router.replace(routeFor(account));
        }
      } catch {
        if (active && isLanding) setShowWelcome(true);
        // Protected routes remain in place while a service recovers; their own
        // authenticated API requests fail closed and explain the connection error.
      }
    }

    void checkAccess();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isAccount, isLanding, normalizedPath, router]);

  return (
    <>
      {children}
      {isLanding && showWelcome && (
        <div className={styles.overlay} role="presentation">
          <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
            <span className={styles.kicker}>NEUROSCIENCE · DATA · RESEARCH</span>
            <div className={styles.mark} aria-hidden="true">NW</div>
            <h2 id="welcome-title">Welcome to NEUROWEAVE</h2>
            <p>Sign in or create an account to unlock the platform. New users choose Patient / Individual or Lab / Researcher before entering any workspace.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/account">Sign in</Link>
              <Link className={styles.secondary} href="/account?mode=register">Create account</Link>
            </div>
            <small>Secure account · Role-based access · Educational prototype</small>
          </section>
        </div>
      )}
    </>
  );
}
