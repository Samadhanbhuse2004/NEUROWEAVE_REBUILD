'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '');

type GateState = 'checking' | 'allowed' | 'unavailable';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<GateState>('checking');
  const [message, setMessage] = useState('');

  const verify = useCallback(async (signal?: AbortSignal) => {
    if (pathname === '/account') {
      setState('allowed');
      setMessage('');
      return;
    }
    if (!apiBase) {
      setState('unavailable');
      setMessage('The authentication API is not configured in this website build.');
      return;
    }
    setState('checking');
    try {
      const response = await fetch(apiBase + '/auth/me', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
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
      setMessage('The authentication service returned HTTP ' + response.status + '. Please retry.');
    } catch (error) {
      if (signal?.aborted) return;
      setState('unavailable');
      setMessage(error instanceof Error ? error.message : 'Could not reach the authentication service.');
    }
  }, [pathname, router]);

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
        <h1 style={{ fontSize: 26, margin: '12px 0' }}>{state === 'checking' ? 'Verifying your session' : 'Authentication required'}</h1>
        <p style={{ color: '#9aadc0', fontSize: 13, lineHeight: 1.7 }}>
          {state === 'checking' ? 'Checking your private backend session before opening research workspaces…' : message}
        </p>
        {state === 'unavailable' && (
          <button type="button" onClick={() => void verify()} style={{ border: 0, borderRadius: 8, padding: '11px 16px', background: '#61d9c3', color: '#071b20', fontWeight: 700, cursor: 'pointer' }}>
            Retry connection
          </button>
        )}
        <p style={{ color: '#71869a', fontSize: 11, marginTop: 18 }}>Use only synthetic or properly de-identified research data. NEUROWEAVE is an educational prototype, not a clinical system.</p>
      </section>
    </main>
  );
}
