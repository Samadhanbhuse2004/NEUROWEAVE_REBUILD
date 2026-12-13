'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

/**
 * GitHub Pages is a static frontend and the API is hosted on another origin.
 * Never hold the entire app behind a cross-origin session request: the API can
 * be cold-starting or blocked by browser cookie/privacy rules.
 *
 * This is only a navigation convenience. Every private API route must continue
 * enforcing authentication and authorization on the backend.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const authEndpoint = apiUrl('/auth/me');
  const primaryAppUrl = process.env.NEXT_PUBLIC_PRIMARY_APP_URL?.trim().replace(/\/+$/, "");

  // GitHub Pages cannot host the server-side API proxy required for first-party
  // session cookies. Send all visitors to the authenticated Vercel deployment.
  useEffect(() => {
    if (!primaryAppUrl || typeof window === 'undefined') return;
    if (!window.location.hostname.endsWith('github.io')) return;

    const path = window.location.pathname.replace(/^\/NEUROWEAVE_REBUILD(?=\/|$)/, '') || '/';
    window.location.replace(`${primaryAppUrl}${path}${window.location.search}${window.location.hash}`);
  }, [primaryAppUrl]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io') && primaryAppUrl) return;
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    const isPublicRoute =
      normalizedPath === '/' ||
      normalizedPath === '/account' ||
      normalizedPath.endsWith('/account') ||
      normalizedPath === '/team' ||
      normalizedPath.endsWith('/team');

    if (isPublicRoute || !authEndpoint) return;

    const controller = new AbortController();
    let active = true;

    async function checkSession() {
      try {
        const response = await fetchWithTimeout(
          authEndpoint,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            signal: controller.signal,
          },
          75_000,
        );

        // Redirect only when the backend explicitly confirms that no valid
        // session exists. Network/CORS/5xx failures must not blank the app.
        if (active && (response.status === 401 || response.status === 403)) {
          router.replace('/account');
        }
      } catch {
        // Keep the UI usable during a cold start or temporary network failure.
        // Protected data/actions remain unavailable because the API enforces auth.
      }
    }

    void checkSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, [pathname, router, authEndpoint, primaryAppUrl]);

  // Render the app immediately; the backend is authoritative for data access.
  return <>{children}</>;
}
