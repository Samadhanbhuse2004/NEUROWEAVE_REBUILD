'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { account_type: 'patient' | 'researcher' };

/** Backend session is authoritative; this gate only improves navigation UX. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    const isPublicRoute = [
      '/', '/account', '/team', '/workspaces',
    ].includes(normalizedPath);
    if (isPublicRoute) return;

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
          router.replace('/account');
          return;
        }
        if (!response.ok) return;

        const account = await response.json() as Account;
        const isPatientOnlyRoute = normalizedPath === '/patient';
        const isResearcherOnlyRoute =
          normalizedPath === '/lab' || normalizedPath === '/models';

        if (account.account_type === 'patient' && isResearcherOnlyRoute) {
          router.replace('/patient');
        } else if (account.account_type === 'researcher' && isPatientOnlyRoute) {
          router.replace('/lab');
        }
      } catch {
        // Keep the interface available during an API cold start. API endpoints
        // still enforce authentication and ownership before returning data.
      }
    }

    void checkSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, [pathname, router]);

  return <>{children}</>;
}
