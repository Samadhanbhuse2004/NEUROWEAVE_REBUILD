'use client';

import { API_BASE_URL } from '@/lib/api';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowRight, CalendarClock, FileText, FolderLock,
  HeartPulse, HardDrive, Scan, ShieldCheck, UploadCloud,
} from 'lucide-react';
import styles from './patient.module.css';

type Account = { user_id: number; email: string; account_type: 'patient' | 'researcher' };
type VaultFile = {
  id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
};
type HealthStatus = { status?: string; database?: string; uploads_enabled?: boolean };

const apiBase = API_BASE_URL;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileCategory(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.edf') || lower.endsWith('.csv') || lower.endsWith('.bdf') || lower.endsWith('.fif') || lower.endsWith('.mat')) return 'EEG / Data';
  if (lower.endsWith('.nii') || lower.endsWith('.nii.gz') || lower.endsWith('.dcm') || lower.endsWith('.zip')) return 'Imaging / Archive';
  if (lower.endsWith('.pdf')) return 'Report / Document';
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'Image';
  return 'Other file';
}

export default function PatientWorkspacePage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBase) {
        setError('The backend API is not configured for this website build.');
        setLoading(false);
        return;
      }
      try {
        const [workspaceResponse, healthResponse] = await Promise.all([
          fetch(`${apiBase}/workspaces/me`, { credentials: 'include', cache: 'no-store' }),
          fetch(`${apiBase}/health`, { cache: 'no-store' }),
        ]);
        if (workspaceResponse.status === 401) {
          if (active) setSignedOut(true);
          return;
        }
        if (!workspaceResponse.ok) throw new Error('Could not load your personal workspace.');
        const workspace = await workspaceResponse.json() as Account;
        const health = healthResponse.ok ? await healthResponse.json() as HealthStatus : {};
        if (workspace.account_type === 'researcher') {
          if (active) setAccount(workspace);
          return;
        }
        const filesResponse = await fetch(`${apiBase}/uploads`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!filesResponse.ok) {
          const body = await filesResponse.json().catch(() => ({}));
          throw new Error(body.detail || 'Could not load private Vault records.');
        }
        const result = await filesResponse.json() as { files?: VaultFile[] };
        if (active) {
          setAccount(workspace);
          setFiles(result.files ?? []);
          setUploadsEnabled(Boolean(health.uploads_enabled) && health.database !== 'unavailable' && health.status !== 'degraded');
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your personal workspace.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files) {
      const category = fileCategory(file.original_name);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [files]);

  const totalBytes = useMemo(() => files.reduce((sum, file) => sum + file.size_bytes, 0), [files]);
  const recentFiles = files.slice().sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  ).slice(0, 8);

  if (loading) {
    return <main className={styles.page}><div className={styles.loading}>Loading your personal workspace…</div></main>;
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>NEUROWEAVE / PERSONAL HEALTH RECORDS</p>
        <div className={styles.titleRow}><span className={styles.heroIcon}><HeartPulse size={24} /></span><h1>Patient &amp; Individual Workspace</h1></div>
        <p>Organise your own saved medical documents and open the relevant analysis tools. This dashboard reports file organisation only; it does not interpret records or provide a diagnosis.</p>
      </header>

      {error && <div className={styles.notice} data-tone="warning"><ShieldCheck size={17} /> {error}</div>}
      {signedOut && (
        <div className={styles.notice} data-tone="info">
          <ShieldCheck size={17} /> Sign in to see your personal Vault records.
          <Link href="/account">Open Account <ArrowRight size={14} /></Link>
        </div>
      )}

      {account?.account_type === 'researcher' ? (
        <div className={styles.notice} data-tone="info">
          This account is registered as a Researcher. Open the lab management workspace to manage your research teams.
          <Link href="/lab">Open Lab Management <ArrowRight size={14} /></Link>
        </div>
      ) : account && (
        <>
          <div className={styles.identity}>
            <div><span>PERSONAL ACCOUNT</span><b>{account.email}</b></div>
            <div className={styles.storageState} data-enabled={uploadsEnabled}>
              <span /> {uploadsEnabled ? 'Private Vault storage enabled' : 'Private Vault storage disabled on this demo'}
            </div>
          </div>

          <section className={styles.stats}>
            <article><span><FolderLock size={16} /> SAVED FILES</span><b>{files.length}</b><small>Owner-only Vault entries</small></article>
            <article><span><HardDrive size={16} /> STORED SIZE</span><b>{formatBytes(totalBytes)}</b><small>Metadata from your private Vault</small></article>
            <article><span><CalendarClock size={16} /> LATEST ADDITION</span><b>{files.length ? new Date(recentFiles[0].created_at).toLocaleDateString() : '—'}</b><small>Vault upload date, not report date</small></article>
          </section>

          <section className={styles.contentGrid}>
            <div className={styles.panel}>
              <div className={styles.panelHeader}><div><span className={styles.kicker}>YOUR DOCUMENTS</span><h2>Recent Vault records</h2></div><Link href="/vault">Open Vault <ArrowRight size={14} /></Link></div>
              {files.length === 0 ? (
                <div className={styles.empty}>
                  <FolderLock size={25} />
                  <h3>No saved files yet</h3>
                  <p>{uploadsEnabled ? 'Files you save in your private Vault will appear here.' : 'This hosted demo currently processes EEG, MRI and Blood files temporarily. Persistent Vault storage is disabled.'}</p>
                  <Link href="/vault">View Medical Vault <ArrowRight size={14} /></Link>
                </div>
              ) : (
                <div className={styles.fileList}>
                  {recentFiles.map(file => (
                    <div className={styles.fileRow} key={file.id}>
                      <span className={styles.fileIcon}><FileText size={17} /></span>
                      <div className={styles.fileInfo}><b>{file.original_name}</b><small>{fileCategory(file.original_name)} · {formatBytes(file.size_bytes)}</small></div>
                      <time>{new Date(file.created_at).toLocaleDateString()}</time>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHeader}><div><span className={styles.kicker}>RECORD BREAKDOWN</span><h2>By file category</h2></div></div>
              {categoryCounts.length === 0 ? (
                <p className={styles.emptyText}>Your file categories will appear after you save records.</p>
              ) : (
                <div className={styles.categoryList}>
                  {categoryCounts.map(([category, count]) => (
                    <div className={styles.categoryRow} key={category}>
                      <span>{category}</span><b>{count}</b>
                    </div>
                  ))}
                </div>
              )}
              <div className={styles.privacyNote}><ShieldCheck size={15} /> Your Vault listing is scoped to the signed-in account. Lab members cannot see these files through organization membership.</div>
            </div>
          </section>

          {!uploadsEnabled && (
            <section className={styles.panel} aria-labelledby="patient-demo-files-title" style={{ marginTop: 14 }}>
              <div className={styles.panelHeader}>
                <div><span className={styles.kicker}>ILLUSTRATIVE PLACEHOLDERS</span><h2 id="patient-demo-files-title">Demo files · not saved</h2></div>
                <span style={{ color: '#d9bd8e', fontSize: 9, fontWeight: 800 }}>DEMO MODE</span>
              </div>
              <div className={styles.fileList}>
                {[
                  ['sample-eeg.csv', 'EEG / Data · synthetic example'],
                  ['sample-mri.nii', 'Imaging / Archive · placeholder only'],
                  ['sample-blood.pdf', 'Report / Document · placeholder only'],
                ].map(([name, detail]) => (
                  <div className={styles.fileRow} key={name}>
                    <span className={styles.fileIcon}><FileText size={17} /></span>
                    <div className={styles.fileInfo}><b>{name}</b><small>{detail} · not stored in your account</small></div>
                  </div>
                ))}
              </div>
              <p className={styles.emptyText} style={{ marginBottom: 0 }}>These examples do not increase Saved Files or Stored Size and cannot be downloaded from the Vault.</p>
            </section>
          )}

          <section className={styles.tools}>
            <div><span className={styles.kicker}>NEXT STEPS</span><h2>Open a research tool</h2><p>These tools provide technical inspection or educational research summaries. They do not replace clinician interpretation.</p></div>
            <div className={styles.toolLinks}>
              <Link href="/vault"><FolderLock size={16} /> Medical Vault</Link>
              <Link href="/eeg"><Activity size={16} /> EEG Analyzer</Link>
              <Link href="/mri"><Scan size={16} /> MRI Inspector</Link>
              <Link href="/blood"><FileText size={16} /> Blood Reports</Link>
              <Link href="/workspaces"><ArrowRight size={16} /> Workspace Hub</Link>
            </div>
          </section>
        </>
      )}

      <footer className={styles.footer}>
        <ShieldCheck size={15} /> The timeline uses the date a file was added to the Vault. It does not infer the date, meaning or clinical significance of a medical event.
      </footer>
    </main>
  );
}
