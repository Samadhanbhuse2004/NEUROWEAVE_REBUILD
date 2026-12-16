'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import Link from 'next/link';

import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, FileText, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import styles from './medical-vault.module.css';
import BackendStatus from './backend-status';

type VaultFile = {
  id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
};

type CsrfResponse = { csrf_token: string };
type ListResponse = { files: VaultFile[] };
type ApiError = { detail?: string };

const apiBase = API_BASE_URL;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export default function MedicalVault({ compact = false }: { compact?: boolean } = {}) {
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [selected, setSelected] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploadsEnabled, setUploadsEnabled] = useState(false);

  async function loadFiles(quiet = false) {
    if (!apiBase) {
      setLoading(false);
      if (!quiet) setError('Backend URL is not configured. Set NEXT_PUBLIC_API_URL and rebuild the frontend.');
      return;
    }
    if (!quiet) setLoading(true);
    try {
      const response = await fetchWithTimeout(apiBase + '/uploads', {
        credentials: 'include',
        cache: 'no-store',
      }, 15000);
      const payload = (await response.json().catch(() => ({}))) as ListResponse & ApiError;
      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? 'Sign in from the Account page to open your private vault.'
            : payload.detail || ('Could not load vault files (HTTP ' + response.status + ').'),
        );
      }
      setFiles(payload.files || []);
      if (!quiet) setError('');
    } catch (reason) {
      if (!quiet) setError(reason instanceof Error ? reason.message : 'Unable to load your private vault.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  async function getCsrfToken() {
    if (!apiBase) throw new Error('Backend URL is not configured.');
    const response = await fetchWithTimeout(apiBase + '/auth/csrf', {
      credentials: 'include',
      cache: 'no-store',
    }, 12000);
    const payload = (await response.json().catch(() => ({}))) as CsrfResponse & ApiError;
    if (!response.ok || !payload.csrf_token) {
      throw new Error(payload.detail || 'Your session is missing or expired. Sign in again.');
    }
    return payload.csrf_token;
  }

  useEffect(() => {
    void loadFiles();
    if (!apiBase) return;
    const controller = new AbortController();
    fetchWithTimeout(apiBase + '/health', { credentials: 'include', signal: controller.signal }, 12000)
      .then(response => { if (!response.ok) throw new Error('Health check failed'); return response.json() as Promise<{ status?: string; database?: string; uploads_enabled?: boolean; vault_storage_configured?: boolean }>; })
      .then(health => setUploadsEnabled(health.uploads_enabled === true && health.vault_storage_configured === true && health.database === 'ok' && health.status === 'ok'))
      .catch(() => { if (!controller.signal.aborted) setUploadsEnabled(false); });
    return () => controller.abort();
  }, []);

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.target.files || []);
    setSelected(incoming);
    setError('');
    setNotice('');
    event.target.value = '';
  }

  async function uploadSelected() {
    setError('');
    setNotice('');
    if (!uploadsEnabled) { setError('Private Vault uploads are disabled until durable private storage is configured.'); return; }
    if (!selected.length) {
      setError('Choose one or more files to upload.');
      return;
    }
    const oversized = selected.find(file => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setError(oversized.name + ' exceeds the 20 MB default upload limit.');
      return;
    }

    setBusy(true);
    let uploaded = 0;
    try {
      const csrfToken = await getCsrfToken();
      for (const file of selected) {
        const body = new FormData();
        body.append('file', file);
        const response = await fetchWithTimeout(apiBase + '/uploads', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-CSRF-Token': csrfToken },
          body,
        }, 45000);
        const payload = (await response.json().catch(() => ({}))) as ApiError;
        if (!response.ok) {
          throw new Error(payload.detail || ('Upload failed for ' + file.name + ' (HTTP ' + response.status + ').'));
        }
        uploaded += 1;
      }
      setSelected([]);
      setNotice(uploaded + ' file(s) stored in your private backend vault.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to upload selected files.');
    } finally {
      await loadFiles(true);
      setBusy(false);
    }
  }

  async function downloadFile(file: VaultFile) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchWithTimeout(apiBase + '/uploads/' + file.id + '/download', {
        credentials: 'include',
        cache: 'no-store',
      }, 45000);
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as ApiError;
        throw new Error(payload.detail || 'Could not download this file.');
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = file.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download this file.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteFile(file: VaultFile) {
    if (!window.confirm('Delete "' + file.original_name + '" from your private vault?')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await fetchWithTimeout(apiBase + '/uploads/' + file.id, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrfToken },
      }, 15000);
      const payload = (await response.json().catch(() => ({}))) as ApiError & { storage_cleanup_pending?: boolean };
      if (!response.ok) {
        throw new Error(payload.detail || 'Could not delete this file.');
      }
      setNotice(payload.storage_cleanup_pending
        ? 'File record deleted. Server storage cleanup still needs attention.'
        : 'File deleted from your private vault.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete this file.');
    } finally {
      await loadFiles(true);
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="medical-vault-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>AUTHENTICATED · OWNER-SCOPED · PRIVATE STORAGE</span>
          <h2 id="medical-vault-title">{compact ? (uploadsEnabled ? 'Upload to your private Vault' : 'Private Vault uploads unavailable') : 'Your private file vault'}</h2>
          <p>{compact ? (uploadsEnabled ? 'Choose a supported, de-identified EEG file to save in your private Vault.' : <>Durable private storage is not enabled, so files cannot be saved here. For temporary EEG analysis, open the <Link href="/eeg">EEG Signal Lab</Link>; selected sources are not stored.</>) : "Upload and manage research files in the backend's private storage. Files are not published to GitHub Pages."}</p>
        </div>
{!compact && (
          <button className={styles.refresh} type="button" onClick={() => void loadFiles()} disabled={loading || busy} aria-label="Refresh vault">
            <RefreshCw size={14} /> Refresh
          </button>
        )}
      </div>

      <BackendStatus />
      {!uploadsEnabled && (
        <div className={styles.demoNotice} role="status">
          <b>PRIVATE UPLOADS UNAVAILABLE</b>
          <span>Durable private storage is not enabled in this hosted environment. The sample entries below are illustrative labels only; they are not stored files and cannot be downloaded. For temporary analysis, use the <Link href="/eeg">EEG Signal Lab</Link>.</span>
        </div>
      )}

      <div className={styles.uploadRow}>
        <label className={styles.fileField}>
          <span>{uploadsEnabled ? 'Select research files' : 'File selection disabled until secure storage is ready'}</span>
          <input
            type="file"
            multiple
            disabled={busy || !uploadsEnabled}
            accept=".csv,.edf,.bdf,.fif,.fif.gz,.set,.mat,.zip"
            onChange={selectFiles}
          />
          <small>{selected.length ? selected.map(file => file.name).join(', ') : uploadsEnabled ? 'EEG recordings only · CSV, EDF, BDF, FIF, SET, MAT and BrainVision ZIP · 20 MB each' : 'Vault upload is unavailable. Use EEG Signal Lab for temporary analysis without saving the source.'}</small>
        </label>
        <button type="button" className={styles.submit} onClick={() => void uploadSelected()} disabled={busy || selected.length === 0 || !uploadsEnabled}>
          <UploadCloud size={14} /> {busy ? 'Working…' : uploadsEnabled ? 'Upload privately' : 'Uploads unavailable'}
        </button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.success} role="status">{notice}</p>}

      {!compact && (
        <>
      <div className={styles.listHeading}>
        <b>Stored files</b>
        <span>{files.length} items</span>
      </div>

      {loading ? (
        <p className={styles.empty}>Loading your private file list…</p>
      ) : files.length === 0 ? (
        <p className={styles.empty}>No files stored yet. Sign in and upload a de-identified research file.</p>
      ) : (
        <div className={styles.fileList}>
          {files.map(file => (
            <article className={styles.file} key={file.id}>
              <span className={styles.fileIcon}><FileText size={17} /></span>
              <div className={styles.fileCopy}>
                <b title={file.original_name}>{file.original_name}</b>
                <small>{formatBytes(file.size_bytes)} · {file.mime_type} · {new Date(file.created_at).toLocaleString()}</small>
                <small>SHA-256 · {file.sha256.slice(0, 16)}…</small>
              </div>
              <div className={styles.actions}>
                <button type="button" onClick={() => void downloadFile(file)} disabled={busy} aria-label={'Download ' + file.original_name}>
                  <Download size={14} />
                </button>
                <button type="button" onClick={() => void deleteFile(file)} disabled={busy} aria-label={'Delete ' + file.original_name}>
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {!uploadsEnabled && (
        <section className={styles.demoFiles} aria-label="Illustrative sample files">
          <div className={styles.listHeading}><b>Example file · not stored</b><span>1 example</span></div>
          {[
            ['sample-eeg.csv', 'EEG / signal sample · synthetic CSV'],
          ].map(([name, detail]) => (
            <div className={styles.demoFile} key={name}>
              <span className={styles.fileIcon}><FileText size={17} /></span>
              <div className={styles.fileCopy}><b>{name}</b><small>{detail}</small><small>Illustrative only · no server object</small></div>
            </div>
          ))}
        </section>
      )}

      <p className={styles.disclaimer}>
        Stored Vault files are kept separate from temporary EEG analysis. Access is restricted to the signed-in owner for list, download and delete. Do not upload identifiable patient records to this student research prototype. Production use still requires operational security review, encrypted backups, access audit logs and retention policies.
      </p>
        </>
      )}

    </section>
  );
}
