'use client';

import { API_BASE_URL } from '@/lib/api';

import { useEffect, useState } from 'react';
import styles from './backend-status.module.css';

type Feature = 'blood' | 'mri' | 'vault';
type Health = {
  status?: string;
  database?: string;
  research_inspection_enabled?: boolean;
  uploads_enabled?: boolean;
  ocr_enabled?: boolean;
};

const apiBase = API_BASE_URL;

export default function BackendStatus({ feature }: { feature: Feature }) {
  const [state, setState] = useState<'checking' | 'connected' | 'degraded' | 'unavailable' | 'not-configured'>('checking');
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    if (!apiBase) {
      setState('not-configured');
      return;
    }

    const controller = new AbortController();
    fetch(apiBase + '/health', {
      credentials: 'include',
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(response => {
        if (!response.ok) throw new Error('Health check failed');
        return response.json() as Promise<Health>;
      })
      .then(data => {
        if (controller.signal.aborted) return;
        setHealth(data);
        setState(data.status === 'ok' && data.database === 'ok' ? 'connected' : data.database === 'unavailable' || data.status === 'degraded' ? 'degraded' : 'connected');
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
    return <p className={styles.warning}>API reachable, but the database health check failed. Sign-in, saved records and lab membership may not work until PostgreSQL is available.</p>;
  }

  const enabled = feature === 'vault'
    ? health?.uploads_enabled
    : health?.research_inspection_enabled;

  if (!enabled) {
    const message = feature === 'vault'
      ? 'Private Vault uploads are disabled until durable storage, backups and retention controls are configured.'
      : feature === 'mri'
        ? 'Backend connected, but MRI inspection is disabled by the server operator.'
        : 'Backend connected, but blood-report extraction is disabled by the server operator.';
    return <p className={styles.warning}>{message}</p>;
  }

  if (feature === 'mri') {
    return <p className={styles.success}>Backend connected · MRI metadata inspection and 3-plane preview are enabled.</p>;
  }

  if (feature === 'blood' && health?.ocr_enabled !== true) {
    return <p className={styles.warning}>Backend connected · searchable-PDF text extraction is enabled. Scanned-page OCR is currently disabled, so image-only pages cannot be read.</p>;
  }

  if (feature === 'blood') {
    return <p className={styles.success}>Backend connected · searchable-PDF extraction and optional scanned-page OCR are enabled.</p>;
  }

  return <p className={styles.success}>Backend connected · private Vault uploads are enabled.</p>;
}
