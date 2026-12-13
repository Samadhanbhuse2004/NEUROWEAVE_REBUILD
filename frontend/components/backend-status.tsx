'use client';

import { useEffect, useState } from 'react';
import styles from './backend-status.module.css';

type Feature = 'research' | 'vault';
type Health = { status?: string; research_inspection_enabled?: boolean; uploads_enabled?: boolean; ocr_enabled?: boolean; };
const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

export default function BackendStatus({ feature }: { feature: Feature }) {
  const [state, setState] = useState<'checking' | 'connected' | 'unavailable' | 'not-configured'>('checking');
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    if (!apiBase) { setState('not-configured'); return; }
    const controller = new AbortController();
    fetch(apiBase + '/health', { credentials: 'include', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Health check failed'); return response.json() as Promise<Health>; })
      .then(data => { setHealth(data); setState(data.status === 'ok' ? 'connected' : 'unavailable'); })
      .catch(() => { if (!controller.signal.aborted) setState('unavailable'); });
    return () => controller.abort();
  }, []);
  if (state === 'not-configured') return <p className={styles.warning}>Backend not configured. Deploy the API and set NEXT_PUBLIC_API_URL to its HTTPS /api/v1 address, then rebuild the frontend.</p>;
  if (state === 'checking') return <p className={styles.info}>Checking NEUROWEAVE backend…</p>;
  if (state === 'unavailable') return <p className={styles.warning}>Backend unavailable. Check the API service, HTTPS URL and the frontend origin in CORS_ORIGINS.</p>;
  const enabled = feature === 'research' ? health?.research_inspection_enabled : health?.uploads_enabled;
  if (feature === 'vault' && !enabled) return <p className={styles.warning}>Backend connected. Private Vault uploads are disabled until durable private storage, backups and retention controls are configured (ENABLE_UPLOADS=false).</p>;
  if (!enabled) return <p className={styles.warning}>Backend connected, but this feature is disabled by the backend operator. Enable the required feature flag and restart the API.</p>;
  if (feature === 'research' && health?.ocr_enabled !== true) return <p className={styles.success}>Backend connected · MRI and PDF text inspection enabled. Scanned-PDF OCR is disabled.</p>;
  return <p className={styles.success}>Backend connected · {feature === 'research' ? 'MRI and blood-report inspection' : 'private Vault uploads'} enabled.</p>;
}
