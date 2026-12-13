'use client';

import { useEffect, useState, type FormEvent } from 'react';
import styles from './eeg-csv-analyzer.module.css';

type BandResult = {
  lower_hz: number;
  upper_hz: number;
  power: number;
  relative_percent: number;
  resolvable: boolean;
};

type ChannelResult = {
  name: string;
  mean: number;
  standard_deviation: number;
  peak_to_peak: number;
  quality_flags: string[];
  signal_units?: string;
  band_power_units?: string;
  bands: Record<string, BandResult>;
};

type EegAnalysis = {
  processor_version: string;
  analysis_method: string;
  sample_rate_hz: number;
  sample_count: number;
  duration_seconds: number;
  channel_count: number;
  frequency_resolution_hz: number;
  channels: ChannelResult[];
  notes: string[];
  source_format?: string;
  annotation_count?: number;
};

type ApiError = { detail?: string };
type ApiSuccess = { filename: string; analysis: EegAnalysis };
type CsrfResponse = { csrf_token: string };
type ApiHealth = { status: string; eeg_analysis_enabled?: boolean };

const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '');

const BAND_NAMES = ['delta', 'theta', 'alpha', 'beta', 'gamma'] as const;

function safeFileStem(filename: string) {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80) || 'eeg-analysis';
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function toAnalysisCsv(filename: string, analysis: EegAnalysis) {
  const escapeCell = (value: string | number | undefined) =>
    '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const header = [
    'file_name', 'processor_version', 'source_format', 'analysis_method',
    'sample_rate_hz', 'sample_count', 'duration_seconds',
    'frequency_resolution_hz', 'channel', 'mean', 'standard_deviation',
    'peak_to_peak', 'signal_units', 'quality_flags',
    ...BAND_NAMES.map(band => band + '_relative_percent'),
  ];
  const rows = analysis.channels.map(channel => [
    filename,
    analysis.processor_version,
    analysis.source_format || 'CSV',
    analysis.analysis_method,
    analysis.sample_rate_hz,
    analysis.sample_count,
    analysis.duration_seconds,
    analysis.frequency_resolution_hz,
    channel.name,
    channel.mean,
    channel.standard_deviation,
    channel.peak_to_peak,
    channel.signal_units || 'source units',
    channel.quality_flags.join('; '),
    ...BAND_NAMES.map(band => (
      channel.bands[band]?.resolvable
        ? channel.bands[band].relative_percent
        : ''
    )),
  ]);
  return '\uFEFF' + [header, ...rows]
    .map(row => row.map(escapeCell).join(','))
    .join('\r\n');
}


export default function EegCsvAnalyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [sampleRate, setSampleRate] = useState('256');
  const [analysis, setAnalysis] = useState<EegAnalysis | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [backendState, setBackendState] = useState<'checking' | 'connected' | 'unavailable' | 'not-configured'>('checking');
  const [eegEnabled, setEegEnabled] = useState(false);

  useEffect(() => {
    if (!apiBase) {
      setBackendState('not-configured');
      return;
    }

    const controller = new AbortController();
    fetch(apiBase + '/health', { credentials: 'include', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Backend health check failed');
        return response.json() as Promise<ApiHealth>;
      })
      .then(health => {
        setEegEnabled(health.eeg_analysis_enabled === true);
        setBackendState('connected');
      })
      .catch(() => {
        if (!controller.signal.aborted) setBackendState('unavailable');
      });

    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setAnalysis(null);

    if (!apiBase) {
      setError('The live API is not configured. Deploy the FastAPI backend, set NEXT_PUBLIC_API_URL to its HTTPS base URL ending in /api/v1, then rebuild the website.');
      return;
    }
    if (!file) {
      setError('Choose an EEG recording file first.');
      return;
    }
    const extension = file.name.toLowerCase().split('.').pop();
    const isCsv = extension === 'csv';
    const isEdf = extension === 'edf';
    const isBrainVision = extension === 'zip';
    if (!isCsv && !isEdf && !isBrainVision) {
      setError('Choose a CSV, EDF/EDF+ or BrainVision ZIP bundle.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('The default backend file limit is 20 MB. Choose a smaller recording.');
      return;
    }

    const parsedRate = Number(sampleRate);
    if (isCsv && (!Number.isFinite(parsedRate) || parsedRate < 2 || parsedRate > 4096)) {
      setError('CSV sampling rate must be between 2 and 4096 Hz.');
      return;
    }

    setBusy(true);
    try {
      const csrfResponse = await fetch(apiBase + '/auth/csrf', {
        credentials: 'include',
      });
      if (!csrfResponse.ok) {
        throw new Error(
          csrfResponse.status === 401
            ? 'Sign in from the Account page before running an EEG analysis.'
            : 'Could not verify your session. Please sign in again.',
        );
      }
      const csrf = (await csrfResponse.json()) as CsrfResponse;
      const body = new FormData();
      body.append('file', file);
      if (isCsv) body.append('sample_rate_hz', String(parsedRate));

      const response = await fetch(apiBase + '/eeg/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf.csrf_token },
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as ApiSuccess & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('Analysis failed (HTTP ' + response.status + ').'));
      }

      setAnalysis(payload.analysis);
      setFilename(payload.filename);
      setStatus((isCsv ? 'CSV' : isEdf ? 'EDF/EDF+' : 'BrainVision ZIP') + ' processed successfully. The temporary source files were not saved to the NEUROWEAVE file store.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to complete EEG analysis.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="eeg-csv-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>EEG SIGNAL PIPELINE · RESEARCH ONLY</span>
          <h2 id="eeg-csv-title">Analyze an EEG recording</h2>
          <p>Upload a wide-format CSV, EDF/EDF+ or a BrainVision ZIP bundle (.vhdr, .eeg, .vmrk). CSV needs a sampling-rate entry; EDF and BrainVision read it from their headers.</p>
        </div>
        <span className={styles.method}>Welch PSD</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>EEG recording file</span>
          <input
            type="file"
            accept=".csv,.edf,.zip,text/csv,application/zip,application/octet-stream"
            onChange={event => {
              setFile(event.target.files?.[0] ?? null);
              setAnalysis(null);
              setError('');
              setStatus('');
            }}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024).toFixed(1) + ' KB' : 'CSV (64–100,000 samples), EDF/EDF+ or BrainVision ZIP · up to 20 MB'}</small>
        </label>

        {(!file || file.name.toLowerCase().endsWith('.csv')) ? (
          <label className={styles.rateField}>
            <span>CSV sampling rate (Hz)</span>
            <input
              type="number"
              min="2"
              max="4096"
              step="any"
              value={sampleRate}
              onChange={event => setSampleRate(event.target.value)}
              required
            />
          </label>
        ) : (
          <div className={styles.rateHint}>
            <span>Sampling rate</span>
            <b>Read from EDF / BrainVision header</b>
          </div>
        )}

        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Analyzing recording…' : 'Run EEG analysis'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>CSV format:</b> header row + numeric sample rows, e.g. <code>sample,time_s,Fp1,Fp2</code>. <b>EDF:</b> MNE reads EEG channel types, sample rate and EDF+ annotation count from the recording. <b>BrainVision ZIP:</b> include exactly one flat .vhdr, .eeg and .vmrk triplet. Analysis is limited to 32 EEG channels and a bounded in-memory sample budget.
      </div>

      <p className={styles.methodNote}>
        New to testing? <a className={styles.sampleDownload} href="https://raw.githubusercontent.com/Samadhanbhuse2004/NEUROWEAVE_REBUILD/main/neuroweave_synthetic_eeg.csv">Download the synthetic 256 Hz CSV sample</a>. It contains 1,024 simulated samples across three channels and is not clinical data.
      </p>

      {!apiBase ? (
        <p className={styles.warning}>Backend not connected: GitHub Pages hosts only this static website. Deploy the FastAPI service, then set the GitHub Actions variable NEXT_PUBLIC_API_URL to its HTTPS API base ending in /api/v1 and redeploy.</p>
      ) : backendState === 'checking' ? (
        <p className={styles.methodNote}>Checking the configured NEUROWEAVE API…</p>
      ) : backendState === 'unavailable' ? (
        <p className={styles.warning}>The configured API could not be reached. Check that the backend is running, allows this website origin in CORS_ORIGINS, and uses HTTPS.</p>
      ) : eegEnabled ? (
        <p className={styles.success}>Backend connected · EEG analysis service enabled.</p>
      ) : (
        <p className={styles.warning}>Backend is online, but EEG analysis is disabled. The backend operator must set ENABLE_EEG_ANALYSIS=true and restart the API.</p>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status">{status}</p>}

      {analysis && (
        <div className={styles.results}>
          <div className={styles.resultTop}>
            <div>
              <span className={styles.eyebrow}>ANALYSIS RESULT</span>
              <h3>{filename}</h3>
            </div>
            <span className={styles.version}>Processor {analysis.processor_version}</span>
          </div>

          <div className={styles.exportActions} aria-label="Export EEG analysis results">
            <button
              type="button"
              className={styles.exportButton}
              onClick={() => downloadTextFile(
                safeFileStem(filename) + '_analysis.json',
                JSON.stringify({ filename, analysis }, null, 2),
                'application/json;charset=utf-8',
              )}
            >
              Download JSON
            </button>
            <button
              type="button"
              className={styles.exportButton}
              onClick={() => downloadTextFile(
                safeFileStem(filename) + '_analysis.csv',
                toAnalysisCsv(filename, analysis),
                'text/csv;charset=utf-8',
              )}
            >
              Download CSV
            </button>
          </div>

          <div className={styles.metrics}>
            <div><small>FORMAT / CHANNELS</small><b>{analysis.source_format || 'CSV'} · {analysis.channel_count}</b></div>
            <div><small>SAMPLES</small><b>{analysis.sample_count.toLocaleString()}</b></div>
            <div><small>DURATION</small><b>{analysis.duration_seconds.toFixed(2)} s</b></div>
            <div><small>SAMPLING RATE</small><b>{analysis.sample_rate_hz} Hz</b></div>
          </div>
          {typeof analysis.annotation_count === 'number' && (
            <p className={styles.methodNote}>EDF+ annotations detected: {analysis.annotation_count}. Annotation text is not exposed.</p>
          )}

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Delta %</th>
                  <th>Theta %</th>
                  <th>Alpha %</th>
                  <th>Beta %</th>
                  <th>Gamma %</th>
                  <th>Quality flags</th>
                </tr>
              </thead>
              <tbody>
                {analysis.channels.map(channel => (
                  <tr key={channel.name}>
                    <td><b>{channel.name}</b><small>σ {channel.standard_deviation} {channel.signal_units || 'source units'}</small></td>
                    {['delta', 'theta', 'alpha', 'beta', 'gamma'].map(band => (
                      <td key={band}>
                        {channel.bands[band]?.resolvable
                          ? channel.bands[band].relative_percent.toFixed(1) + '%'
                          : 'N/R'}
                      </td>
                    ))}
                    <td>{channel.quality_flags.length ? channel.quality_flags.join(', ') : 'No simple flags'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className={styles.methodNote}>{analysis.analysis_method}</p>
          {analysis.notes.map(note => <p className={styles.note} key={note}>{note}</p>)}
        </div>
      )}

      <p className={styles.disclaimer}>
        Research signal summaries only. CSV values retain their input units; MNE converts EDF EEG values to volts and band powers to V². Estimates depend on montage, reference, filtering, artifacts and recording conditions. They are not a diagnosis or seizure prediction.
      </p>
    </section>
  );
}
