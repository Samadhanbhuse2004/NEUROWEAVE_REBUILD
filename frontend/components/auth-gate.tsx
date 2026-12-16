'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type Account = { account_type: 'patient' | 'researcher'; onboarding_completed: boolean };
function routeFor(account: Account): string { return account.account_type === 'researcher' ? '/lab' : '/patient'; }
function requiredWorkspace(path: string): 'patient' | 'researcher' | null {
  if (path === '/patient' || path.startsWith('/patient/')) return 'patient';
  const researcherPaths = ['/lab', '/eeg', '/research'];
  return researcherPaths.some(prefix => path === prefix || path.startsWith(prefix + '/')) ? 'researcher' : null;
}

/** Protect private workspaces without covering the public landing page with a login modal. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  // Analyzer and learning pages are public; uploads and Vault actions still require a valid API session.
  const isPublic = normalizedPath === '/' || normalizedPath === '/account' || normalizedPath === '/team'
    || normalizedPath === '/eeg' || normalizedPath === '/research' || normalizedPath === '/workspaces'
    || normalizedPath === '/privacy' || normalizedPath === '/terms' || normalizedPath === '/contact' || normalizedPath === '/roadmap'
    || normalizedPath.startsWith('/awareness');

  useEffect(() => {
    if (isPublic) return;
    let active = true;
    const controller = new AbortController();
    async function checkAccess() {
      try {
        const response = await fetchWithTimeout(apiUrl('/auth/me'), { credentials: 'include', cache: 'no-store', signal: controller.signal }, 15000);
        if (!active) return;
        if (response.status === 401 || response.status === 403) { router.replace('/account'); return; }
        if (!response.ok) return;
        const account = await response.json() as Account;
        if (!account.onboarding_completed) { if (normalizedPath !== '/onboarding') router.replace('/onboarding'); return; }
        if (normalizedPath === '/onboarding') { router.replace(routeFor(account)); return; }
        const required = requiredWorkspace(normalizedPath);
        if (required && required !== account.account_type) router.replace(routeFor(account));
      } catch { /* Protected APIs fail closed and show their own connection state. */ }
    }
    void checkAccess();
    return () => { active = false; controller.abort(); };
  }, [isPublic, normalizedPath, router]);

  return <>{children}</>;
}
