'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import { useEffect, useState } from 'react';
import styles from './backend-status.module.css';

type Health = {
  status?: string;
  database?: string;
  uploads_enabled?: boolean;
};

const apiBase = API_BASE_URL;

export default function BackendStatus() {
  const [state, setState] = useState<'checking' | 'connected' | 'degraded' | 'unavailable' | 'not-configured'>('checking');
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    if (!apiBase) {
      setState('not-configured');
      return;
    }

    const controller = new AbortController();
    fetchWithTimeout(apiBase + '/health', {
      credentials: 'include',
      signal: controller.signal,
      cache: 'no-store',
    }, 12000)
      .then(response => {
        if (!response.ok) throw new Error('Health check failed');
        return response.json() as Promise<Health>;
      })
      .then(data => {
        if (controller.signal.aborted) return;
        setHealth(data);
        setState(data.status === 'ok' && data.database === 'ok'
          ? 'connected'
          : data.database === 'unavailable' || data.status === 'degraded'
            ? 'degraded'
            : 'connected');
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('unavailable');
      });

    return () => controller.abort();
  }, []);

  if (state === 'not-configured') {
    return <p className={styles.warning}>Backend not configured. Set the API URL in the frontend deployment and rebuild.</p>;
  }
  if (state === 'checking') return <p className={styles.info}>Checking NEUROWEAVE backend…</p>;
  if (state === 'unavailable') {
    return <p className={styles.warning}>Backend unavailable. Check the API service and HTTPS proxy.</p>;
  }
  if (state === 'degraded') {
    return <p className={styles.warning}>API reachable, but the database health check failed. Sign-in and saved-record features may not work until PostgreSQL is available.</p>;
  }
  if (!health?.uploads_enabled) {
    return <p className={styles.warning}>Private Vault uploads are disabled until durable storage, backups and retention controls are configured.</p>;
  }

  return <p className={styles.success}>Backend connected · private Vault uploads are enabled.</p>;
}
