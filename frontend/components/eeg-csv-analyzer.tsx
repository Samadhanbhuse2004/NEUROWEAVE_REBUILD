'use client';

import { useState, type FormEvent } from 'react';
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
};

type ApiError = { detail?: string };
type ApiSuccess = { filename: string; analysis: EegAnalysis };
type CsrfResponse = { csrf_token: string };

const apiBase = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');

export default function EegCsvAnalyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [sampleRate, setSampleRate] = useState('256');
  const [analysis, setAnalysis] = useState<EegAnalysis | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setAnalysis(null);

    if (!apiBase) {
      setError('Backend URL is not configured. Set NEXT_PUBLIC_API_URL in the frontend deployment and rebuild.');
      return;
    }
    if (!file) {
      setError('Choose a CSV file first.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('This analysis endpoint currently accepts CSV files only.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('The default backend file limit is 20 MB. Choose a smaller CSV.');
      return;
    }

    const parsedRate = Number(sampleRate);
    if (!Number.isFinite(parsedRate) || parsedRate < 2 || parsedRate > 4096) {
      setError('Sampling rate must be between 2 and 4096 Hz.');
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
      body.append('sample_rate_hz', String(parsedRate));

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
      setStatus('CSV processed successfully. The backend does not save this file to the NEUROWEAVE file store.');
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
          <span className={styles.eyebrow}>REAL CSV PIPELINE · RESEARCH ONLY</span>
          <h2 id="eeg-csv-title">Analyze an EEG CSV</h2>
          <p>Upload a wide-format CSV with one numeric signal column per channel and enter the recording sampling rate.</p>
        </div>
        <span className={styles.method}>Welch PSD</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>EEG CSV file</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={event => {
              setFile(event.target.files?.[0] ?? null);
              setAnalysis(null);
              setError('');
              setStatus('');
            }}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024).toFixed(1) + ' KB' : 'CSV only · up to 20 MB · at least 64 rows'}</small>
        </label>

        <label className={styles.rateField}>
          <span>Sampling rate (Hz)</span>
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

        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Analyzing CSV…' : 'Run EEG analysis'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>CSV format:</b> header row + numeric sample rows. Example headers:
        <code>sample,time_s,Fp1,Fp2</code>. Common sample/time columns are ignored. Blank, non-finite and malformed channel values are rejected.
      </div>

      {!apiBase && (
        <p className={styles.warning}>Backend is not connected in this frontend build. Configure NEXT_PUBLIC_API_URL and redeploy the frontend.</p>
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

          <div className={styles.metrics}>
            <div><small>CHANNELS</small><b>{analysis.channel_count}</b></div>
            <div><small>SAMPLES</small><b>{analysis.sample_count.toLocaleString()}</b></div>
            <div><small>DURATION</small><b>{analysis.duration_seconds.toFixed(2)} s</b></div>
            <div><small>RESOLUTION</small><b>{analysis.frequency_resolution_hz} Hz</b></div>
          </div>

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
                    <td><b>{channel.name}</b><small>σ {channel.standard_deviation}</small></td>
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
        Research signal summaries only. Band-power estimates depend on montage, reference, units, filtering, artifacts and recording conditions. They must not be interpreted as diagnosis or seizure prediction.
      </p>
    </section>
  );
}
