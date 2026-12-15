'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { API_BASE_URL } from '@/lib/api';
import { Bot, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import styles from './research-copilot.module.css';

type VaultFile = {
  id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
};
type Evidence = {
  file_id: number;
  source_type: string;
  sample_rate_hz?: number;
  sample_count?: number;
  duration_seconds?: number;
  channels?: Array<{
    channel_reference: string;
    bands: Record<string, { relative_percent: number | null; resolvable: boolean }>;
    quality_flags: string[];
  }>;
  markers?: Array<{
    marker: string;
    value: number;
    reported_value: string;
    unit: string | null;
    reference_interval: { lower: number; upper: number } | null;
    reported_flag: string | null;
    source_page: number;
  }>;
  dimensions_voxels?: number[];
  voxel_spacing_mm?: number[];
  slice_count?: number;
};
type CopilotResult = {
  question: string;
  model_status: string;
  model: string | null;
  answer: string | null;
  message: string | null;
  citation_check: {
    status: string;
    references: Array<{ file_id: number; page: number | null }>;
    invalid_references: Array<{ file_id: number; page: number | null }>;
  };
  evidence: Evidence[];
  warnings: string[];
  clinical_boundary: string;
};
type ApiError = { detail?: string };
type CsrfResponse = { csrf_token: string };

const apiBase = API_BASE_URL;

function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export default function ResearchCopilot() {
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [question, setQuestion] = useState('');
  const [sampleRate, setSampleRate] = useState('256');
  const [result, setResult] = useState<CopilotResult | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadFiles() {
    if (!apiBase) {
      setLoadingFiles(false);
      setError('Backend URL is not configured. Set NEXT_PUBLIC_API_URL and rebuild the frontend.');
      return;
    }
    setLoadingFiles(true);
    try {
      const response = await fetch(apiBase + '/uploads', {
        credentials: 'include',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => ({}))) as { files?: VaultFile[] } & ApiError;
      if (!response.ok) {
        throw new Error(response.status === 401
          ? 'Sign in from the Account page to use your private research sources.'
          : payload.detail || 'Could not load private files.');
      }
      const eegFiles = (payload.files || []).filter(file => /\.(csv|edf)$/i.test(file.original_name));
      setFiles(eegFiles);
      setSelectedIds(current => current.filter(id => eegFiles.some(file => file.id === id)));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load private files.');
    } finally {
      setLoadingFiles(false);
    }
  }

  useEffect(() => {
    void loadFiles();
  }, []);

  function toggleFile(id: number) {
    setSelectedIds(current =>
      current.includes(id) ? current.filter(item => item !== id) : [...current, id].slice(0, 10),
    );
    setResult(null);
    setError('');
    setNotice('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setResult(null);

    if (!apiBase) {
      setError('Backend URL is not configured.');
      return;
    }
    if (!question.trim() || question.trim().length < 3) {
      setError('Enter a research question with at least 3 characters.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one file from your private vault.');
      return;
    }
    if (selectedIds.length > 10) {
      setError('Select no more than 10 files at a time.');
      return;
    }

    const hasCsv = files.some(file =>
      selectedIds.includes(file.id) && file.original_name.toLowerCase().endsWith('.csv'),
    );
    const parsedRate = Number(sampleRate);
    if (hasCsv && (!Number.isFinite(parsedRate) || parsedRate < 2 || parsedRate > 4096)) {
      setError('EEG CSV sampling rate must be between 2 and 4096 Hz.');
      return;
    }

    setBusy(true);
    try {
      const csrfResponse = await fetch(apiBase + '/auth/csrf', {
        credentials: 'include',
        cache: 'no-store',
      });
      const csrfPayload = (await csrfResponse.json().catch(() => ({}))) as CsrfResponse & ApiError;
      if (!csrfResponse.ok || !csrfPayload.csrf_token) {
        throw new Error(csrfPayload.detail || 'Your session is missing or expired. Sign in again.');
      }

      const response = await fetch(apiBase + '/research/ask', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfPayload.csrf_token,
        },
        body: JSON.stringify({
          question: question.trim(),
          file_ids: selectedIds,
          ...(hasCsv ? { sample_rate_hz: parsedRate } : {}),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as CopilotResult & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('Research request failed (HTTP ' + response.status + ').'));
      }
      setResult(payload);
      if (payload.model_status === 'not_configured') {
        setNotice('Evidence retrieval succeeded. No language model is configured, so no AI answer was generated.');
      } else if (payload.model_status === 'unavailable') {
        setNotice('Evidence retrieval succeeded, but the local model is currently unavailable.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to complete this research query.');
    } finally {
      setBusy(false);
    }
  }

  function sourceName(fileId: number) {
    return files.find(file => file.id === fileId)?.original_name || ('Vault file #' + fileId);
  }

  return (
    <section className={styles.panel} aria-labelledby="research-copilot-title">
      <div className={styles.heading}>
        <div className={styles.icon}><Bot size={18} /></div>
        <div className={styles.headingCopy}>
          <span className={styles.eyebrow}>EVIDENCE-FIRST · OPTIONAL LOCAL LLM</span>
          <h2 id="research-copilot-title">Research Copilot</h2>
          <p>Ask questions about supported EEG CSV and EDF recordings in your private Vault. Evidence is retrieved before any model is called.</p>
        </div>
        <button className={styles.refresh} type="button" onClick={() => void loadFiles()} disabled={loadingFiles || busy} aria-label="Refresh private sources">
          <RefreshCw size={14} />
        </button>
      </div>

      <form onSubmit={submit} className={styles.form}>
        <fieldset className={styles.sources}>
          <legend>Choose private evidence sources (up to 10)</legend>
          {loadingFiles ? (
            <p className={styles.empty}>Loading private vault…</p>
          ) : files.length === 0 ? (
            <p className={styles.empty}>No supported EEG CSV or EDF recordings found in your private Vault.</p>
          ) : (
            <div className={styles.sourceList}>
              {files.map(file => (
                <label className={styles.source} key={file.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(file.id)}
                    onChange={() => toggleFile(file.id)}
                    disabled={!selectedIds.includes(file.id) && selectedIds.length >= 10}
                  />
                  <span className={styles.sourceText}>
                    <b>{file.original_name}</b>
                    <small>{formatSize(file.size_bytes)} · {file.mime_type}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        {files.some(file => selectedIds.includes(file.id) && file.original_name.toLowerCase().endsWith('.csv')) && (
          <label className={styles.rate}>
            <span>EEG CSV sampling rate (Hz)</span>
            <input
              type="number"
              min="2"
              max="4096"
              step="any"
              value={sampleRate}
              onChange={event => setSampleRate(event.target.value)}
            />
          </label>
        )}

        <label className={styles.question}>
          <span>Your research question</span>
          <textarea
            value={question}
            onChange={event => setQuestion(event.target.value)}
            maxLength={1200}
            rows={3}
            placeholder="Example: Summarize the EEG channel statistics and band-power results from this recording."
          />
          <small>{question.length}/1200</small>
        </label>

        <button className={styles.submit} type="submit" disabled={busy || loadingFiles || files.length === 0}>
          <Search size={14} /> {busy ? 'Retrieving evidence…' : 'Retrieve evidence & ask copilot'}
        </button>
      </form>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      {result && (
        <div className={styles.results}>
          <div className={styles.resultHeader}>
            <div>
              <span className={styles.eyebrow}>RESEARCH RESPONSE</span>
              <h3>{result.model ? 'Model: ' + result.model : 'Structured evidence retrieval'}</h3>
            </div>
            <span className={styles.state}>{result.model_status.replaceAll('_', ' ')}</span>
          </div>

          {result.answer ? (
            <>
              <div className={styles.answer}>{result.answer}</div>
              <p className={styles.citations}>
                Citation check: <b>{result.citation_check.status}</b>
                {result.citation_check.references.map((reference, index) => (
                  <span key={index}> · {sourceName(reference.file_id)}{reference.page ? ', p.' + reference.page : ''}</span>
                ))}
              </p>
              {result.citation_check.status !== 'valid' && (
                <p className={styles.notice}>The model answer has missing or unverified source references. Check it manually against the evidence below.</p>
              )}
            </>
          ) : (
            <p className={styles.notice}>{result.message || 'No AI-generated answer was returned.'}</p>
          )}

          <div className={styles.evidenceHeading}>
            <b>Retrieved evidence</b>
            <span>{result.evidence.length} source summaries</span>
          </div>
          {result.evidence.map((item, index) => (
            <article className={styles.evidence} key={item.file_id + '-' + index}>
              <b>{sourceName(item.file_id)}</b>
              <small>{item.source_type.replaceAll('_', ' ')}</small>
              {item.markers?.map((marker, markerIndex) => (
                <p key={marker.marker + '-' + markerIndex}>
                  {marker.marker.replaceAll('_', ' ')}: {marker.reported_value} {marker.unit || '(unit not stated)'}
                  {marker.reference_interval
                    ? ' · source range ' + marker.reference_interval.lower + '–' + marker.reference_interval.upper
                    : ''}
                  {' · page ' + marker.source_page}
                </p>
              ))}
              {item.channels?.map((channel, channelIndex) => (
                <p key={channel.channel_reference + '-' + channelIndex}>
                  {channel.channel_reference}: {Object.entries(channel.bands).map(([name, value]) =>
                    name + ' ' + (value.resolvable && value.relative_percent != null ? value.relative_percent.toFixed(1) + '%' : 'N/R')
                  ).join(' · ')}
                </p>
              ))}
              {item.dimensions_voxels && (
                <p>Volume: {item.dimensions_voxels.join(' × ')} voxels · {item.voxel_spacing_mm?.join(' × ')} mm spacing</p>
              )}
            </article>
          ))}
          {result.warnings.map((warning, index) => <p className={styles.warning} key={index}>{warning}</p>)}
          <p className={styles.disclaimer}>{result.clinical_boundary}</p>
        </div>
      )}

      <p className={styles.disclaimer}>
        <ShieldCheck size={13} /> Local LLM is optional and disabled unless the backend operator configures Ollama. The Copilot is not a medical device. No diagnosis, prognosis, seizure prediction or treatment recommendation is permitted.
      </p>
    </section>
  );
}
