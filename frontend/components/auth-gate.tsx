'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { apiUrl, fetchWithTimeout } from '@/lib/api';

type GateState = 'checking' | 'allowed' | 'unavailable';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<GateState>('checking');
  const [message, setMessage] = useState('Checking your private backend session…');

  // The account route must remain reachable, including when the app is hosted
  // below the GitHub Pages project base path.
  const isAccountRoute = pathname === '/account' || pathname.endsWith('/account');
  const authEndpoint = apiUrl('/auth/me');

  const verify = useCallback(async (signal?: AbortSignal) => {
    if (isAccountRoute) {
      setState('allowed');
      setMessage('');
      return;
    }

    if (!authEndpoint) {
      setState('unavailable');
      setMessage('The authentication API is not configured in this website build.');
      return;
    }

    setState('checking');
    setMessage('Connecting to the secure authentication service…');
    const slowNotice = window.setTimeout(() => {
      setMessage('The backend may be waking from idle. This can take about a minute on the free hosting plan…');
    }, 8_000);

    try {
      const response = await fetchWithTimeout(
        authEndpoint,
        {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
        75_000,
      );

      if (response.ok) {
        setState('allowed');
        setMessage('');
        return;
      }

      if (response.status === 401 || response.status === 403) {
        router.replace('/account');
        return;
      }

      setState('unavailable');
      setMessage(`The authentication service returned HTTP ${response.status}. You can retry or open sign in.`);
    } catch (error) {
      if (signal?.aborted) return;

      setState('unavailable');
      if (error instanceof Error && error.name === 'TimeoutError') {
        setMessage('The backend did not respond in 75 seconds. It may still be starting, or the service/database may be unavailable. Retry the connection or open sign in.');
      } else {
        setMessage(error instanceof Error ? error.message : 'Could not reach the authentication service. Check your internet connection and retry.');
      }
    } finally {
      window.clearTimeout(slowNotice);
    }
  }, [authEndpoint, isAccountRoute, router]);

  useEffect(() => {
    const controller = new AbortController();
    void verify(controller.signal);
    return () => controller.abort();
  }, [verify]);

  if (state === 'allowed') return <>{children}</>;

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#0b1220', color: '#edf3f8', fontFamily: 'Manrope, Arial, sans-serif' }}>
      <section style={{ width: 'min(100%, 480px)', padding: 28, border: '1px solid #294156', borderRadius: 18, background: '#111d2d' }}>
        <div style={{ color: '#6de0cb', fontSize: 11, letterSpacing: '.16em' }}>NEUROWEAVE · SECURE WORKSPACE</div>
        <h1 style={{ fontSize: 26, margin: '12px 0' }}>
          {state === 'checking' ? 'Verifying your session' : 'Session check unavailable'}
        </h1>
        <p role="status" aria-live="polite" style={{ color: '#9aadc0', fontSize: 13, lineHeight: 1.7 }}>
          {message}
        </p>
        {state === 'checking' ? (
          <div style={{ color: '#6de0cb', fontSize: 12, marginTop: 16 }}>Connection attempt in progress…</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <button type="button" onClick={() => void verify()} style={{ border: 0, borderRadius: 8, padding: '11px 16px', background: '#61d9c3', color: '#071b20', fontWeight: 700, cursor: 'pointer' }}>
              Retry connection
            </button>
            <Link href="/account" style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid #476176', borderRadius: 8, padding: '10px 14px', color: '#edf3f8', textDecoration: 'none', fontSize: 13 }}>
              Open sign in / register
            </Link>
          </div>
        )}
        <p style={{ color: '#71869a', fontSize: 11, marginTop: 18 }}>Use only synthetic or properly de-identified research data. NEUROWEAVE is an educational prototype, not a clinical system.</p>
      </section>
    </main>
  );
}
