'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';

import { useEffect, useState, type FormEvent } from 'react';
import { Pause, Play, Rewind, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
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
  preview_values?: number[];
  quality_metrics?: { outlier_sample_percent: number; flatline_window_percent: number };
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
  ignored_columns?: string[];
  source_format?: string;
  annotation_count?: number;
  filter_settings?: { highpass_hz: number | null; lowpass_hz: number | null; notch_hz: number | null };
};

type ApiError = { detail?: string };
type ApiSuccess = { filename: string; analysis: EegAnalysis };
type CsrfResponse = { csrf_token: string };
type ApiHealth = { status: string; database?: string; eeg_analysis_enabled?: boolean };

const apiBase = API_BASE_URL;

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



function signalPath(
  values: number[],
  top: number,
  height: number,
  left: number,
  width: number,
  fullMin: number,
  fullMax: number,
) {
  if (!values.length) return '';
  const span = Math.max(fullMax - fullMin, Number.EPSILON);
  return values.map((value, index) => {
    const x = left + (index / Math.max(values.length - 1, 1)) * width;
    const normalized = (value - fullMin) / span;
    const y = top + height * 0.14 + (1 - normalized) * height * 0.72;
    return (index === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
  }).join(' ');
}

function humanizeFlag(flag: string) {
  return flag.replace(/_/g, ' ');
}

export default function EegCsvAnalyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [sampleRate, setSampleRate] = useState('256');
  const [highpassHz, setHighpassHz] = useState('0');
  const [lowpassHz, setLowpassHz] = useState('0');
  const [notchHz, setNotchHz] = useState('0');
  const [selectedChannel, setSelectedChannel] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [autoFocus, setAutoFocus] = useState(true);
  const [autoFocusInterval, setAutoFocusInterval] = useState(3);
  const [playbackPlaying, setPlaybackPlaying] = useState(true);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [analysis, setAnalysis] = useState<EegAnalysis | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [backendState, setBackendState] = useState<'checking' | 'connected' | 'unavailable' | 'not-configured'>('checking');
  const [eegEnabled, setEegEnabled] = useState(false);

  // Advance a real playback position over the analyzed recording. The visible
  // marker and elapsed-time readout are driven by this state, not a CSS animation.
  useEffect(() => {
    if (!playbackPlaying || !analysis || analysis.duration_seconds <= 0) return;
    const timer = window.setInterval(() => {
      setPlaybackPosition(current =>
        Math.min(analysis.duration_seconds, current + 0.1 * playbackSpeed)
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [playbackPlaying, analysis, playbackSpeed]);

  useEffect(() => {
    if (analysis && playbackPosition >= analysis.duration_seconds) {
      setPlaybackPlaying(false);
    }
  }, [analysis, playbackPosition]);

  // Optional focus scanning: all channels remain visible and synchronized;
  // only the highlighted channel and its detail panels advance automatically.
  useEffect(() => {
    if (!autoFocus || !playbackPlaying || !analysis || analysis.channels.length < 2) return;
    const timer = window.setInterval(() => {
      setSelectedChannel(current => {
        const currentIndex = Math.max(0, analysis.channels.findIndex(channel => channel.name === current));
        return analysis.channels[(currentIndex + 1) % analysis.channels.length].name;
      });
    }, autoFocusInterval * 1000);
    return () => window.clearInterval(timer);
  }, [autoFocus, autoFocusInterval, playbackPlaying, analysis]);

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
        setEegEnabled(health.eeg_analysis_enabled === true && health.database !== 'unavailable');
        setBackendState(health.database === 'unavailable' || health.status === 'degraded' ? 'unavailable' : 'connected');
      })
      .catch(() => {
        if (!controller.signal.aborted) setBackendState('unavailable');
      });

    return () => controller.abort();
  }, []);

  async function loadSampleRecording() {
    setSampleLoading(true);
    setError('');
    setStatus('');
    setAnalysis(null);
    try {
      const response = await fetch('/neuroweave_synthetic_eeg.csv', { cache: 'no-store' });
      if (!response.ok) throw new Error('The built-in synthetic EEG sample could not be loaded.');
      const sampleBlob = await response.blob();
      const sampleFile = new File([sampleBlob], 'neuroweave_synthetic_eeg.csv', { type: 'text/csv' });
      setFile(sampleFile);
      setSampleRate('256');
      setFilename('');
      setSelectedChannel('');
      setPlaybackPlaying(false);
      setPlaybackPosition(0);
      setZoomLevel(1);
      setStatus('Synthetic EEG sample loaded (1,024 samples · 256 Hz · 3 channels). Sign in, then run EEG analysis.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the synthetic EEG sample.');
    } finally {
      setSampleLoading(false);
    }
  }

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
    const lowerName = file.name.toLowerCase();
    const extension = lowerName.split('.').pop();
    const isCsv = extension === 'csv';
    const isEdf = extension === 'edf';
    const isBrainVision = extension === 'zip';
    const isBdf = extension === 'bdf';
    const isSet = extension === 'set';
    const isFif = extension === 'fif' || lowerName.endsWith('.fif.gz');
    const isMat = extension === 'mat';
    if (!isCsv && !isEdf && !isBrainVision && !isBdf && !isSet && !isFif && !isMat) {
      setError('Choose CSV, EDF/EDF+, BrainVision ZIP, BDF, embedded-data SET, FIF/FIF.GZ or MATLAB MAT.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('The default backend file limit is 20 MB. Choose a smaller recording.');
      return;
    }

    const parsedRate = Number(sampleRate);
    if ((isCsv || (isMat && sampleRate.trim())) && (!Number.isFinite(parsedRate) || parsedRate < 2 || parsedRate > 4096)) {
      setError('Sampling rate must be between 2 and 4096 Hz.');
      return;
    }
    const highpass = Number(highpassHz || 0);
    const lowpass = Number(lowpassHz || 0);
    const notch = Number(notchHz || 0);
    if ([highpass, lowpass, notch].some(value => !Number.isFinite(value) || value < 0)) {
      setError('Filter cutoffs must be finite non-negative values. Enter 0 to disable a filter.');
      return;
    }
    if (highpass > 0 && lowpass > 0 && highpass >= lowpass) {
      setError('High-pass cutoff must be lower than low-pass cutoff.');
      return;
    }

    setBusy(true);
    try {
      const csrfResponse = await fetchWithTimeout(apiBase + '/auth/csrf', {
        credentials: 'include',
      }, 75_000);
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
      if (isCsv || (isMat && sampleRate.trim())) body.append('sample_rate_hz', String(parsedRate));
      if (highpass > 0) body.append('highpass_hz', String(highpass));
      if (lowpass > 0) body.append('lowpass_hz', String(lowpass));
      if (notch > 0) body.append('notch_hz', String(notch));

      const response = await fetchWithTimeout(apiBase + '/eeg/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf.csrf_token },
        body,
      }, 108_000);
      const payload = (await response.json().catch(() => ({}))) as ApiSuccess & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('Analysis failed (HTTP ' + response.status + ').'));
      }

      setAnalysis(payload.analysis);
      setPlaybackPlaying(true);
      setPlaybackPosition(0);
      setZoomLevel(1);
      setFilename(payload.filename);
      setSelectedChannel(payload.analysis.channels[0]?.name ?? '');
      setAutoFocus(true);
      const formatName = isCsv ? 'CSV' : isEdf ? 'EDF/EDF+' : isBrainVision ? 'BrainVision ZIP' : isBdf ? 'BDF' : isSet ? 'EEGLAB SET' : isFif ? 'FIF' : 'MATLAB MAT';
      setStatus(formatName + ' processed successfully. The temporary source file was not saved to the NEUROWEAVE Vault.');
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
          <p>Analyze EEG recordings, inspect the uploaded signal waveform, compare channel band-power summaries and review simple signal-quality flags. Outputs are research summaries, not a diagnosis.</p>
        </div>
        <span className={styles.method}>Welch PSD</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>EEG recording file</span>
          <input
            type="file"
            accept=".csv,.edf,.zip,.bdf,.set,.fif,.fif.gz,.mat,text/csv,application/zip,application/octet-stream"
            onChange={event => {
              const nextFile = event.target.files?.[0] ?? null;
              setFile(nextFile);
              if (nextFile?.name.toLowerCase().endsWith('.mat')) setSampleRate('');
              else if (nextFile?.name.toLowerCase().endsWith('.csv')) setSampleRate('256');
              setAnalysis(null);
              setPlaybackPlaying(false);
              setPlaybackPosition(0);
              setZoomLevel(1);
              setError('');
              setStatus('');
            }}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024).toFixed(1) + ' KB' : 'CSV, EDF/EDF+, BrainVision ZIP, BDF, SET, FIF/FIF.GZ or MAT · up to 20 MB'}</small>
        </label>

        {(!file || file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.mat')) ? (
          <label className={styles.rateField}>
            <span>{file?.name.toLowerCase().endsWith('.mat') ? 'MAT sampling rate (Hz; optional if stored in file)' : 'CSV sampling rate (Hz)'}</span>
            <input
              type="number"
              min="2"
              max="4096"
              step="any"
              value={sampleRate}
              onChange={event => setSampleRate(event.target.value)}
              required={!file || file.name.toLowerCase().endsWith('.csv')}
            />
          </label>
        ) : (
          <div className={styles.rateHint}>
            <span>Sampling rate</span>
            <b>Read from recording header</b>
          </div>
        )}

        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Analyzing recording…' : 'Run EEG analysis'}
        </button>
      </form>

      {busy && (
        <section className={styles.processingStage} role="status" aria-live="polite">
          <div className={styles.processingHeader}><span className={styles.eyebrow}>EEG PROCESSING IN PROGRESS</span><b>Analyzing uploaded recording</b></div>
          <div className={styles.liveTrace} aria-label="Animated processing visual, not a live diagnostic trace"><svg viewBox="0 0 900 90" preserveAspectRatio="none"><path d="M0 46 L55 46 68 40 78 52 91 46 145 46 158 12 171 78 185 46 235 46 249 39 261 54 274 46 328 46 342 18 355 74 368 46 423 46 437 34 450 58 463 46 518 46 532 10 545 80 558 46 613 46 627 37 640 55 653 46 708 46 722 16 735 76 748 46 803 46 817 38 830 54 843 46 900 46"/></svg><span /></div>
          <div className={styles.processingSteps}><span>01 · Validate file</span><span>02 · Read channels</span><span>03 · Filter &amp; compute PSD</span><span>04 · Build waveform preview</span></div>
          <p>Animation shows processing activity only. The measured waveform and metrics appear after the backend returns results.</p>
        </section>
      )}
      <div className={styles.processingGrid}>
        <label><span>High-pass (Hz)</span><input type="number" min="0" max="2048" step="0.1" value={highpassHz} onChange={event => setHighpassHz(event.target.value)} /><small>0 = off</small></label>
        <label><span>Low-pass (Hz)</span><input type="number" min="0" max="4096" step="0.1" value={lowpassHz} onChange={event => setLowpassHz(event.target.value)} /><small>0 = off</small></label>
        <label><span>Notch (Hz)</span><input type="number" min="0" max="4096" step="0.1" value={notchHz} onChange={event => setNotchHz(event.target.value)} /><small>Use 50 Hz when below Nyquist</small></label>
      </div>
      <p className={styles.filterHelp}>Optional zero-phase filtering is applied before summaries and waveform previews. Cutoffs must be below the recording’s Nyquist frequency. Start with filters disabled unless your research protocol specifies them.</p>

      <div className={styles.guidance}>
        <b>CSV:</b> wide table with numeric channel columns and a sampling rate. <b>EDF/EDF+:</b> read from headers. <b>BrainVision ZIP:</b> one flat .vhdr/.eeg/.vmrk triplet. <b>BDF/FIF:</b> MNE readers. <b>SET:</b> embedded-data EEGLAB only. <b>MAT:</b> numeric 2-D matrix with samples × channels (or transposed); sampling rate comes from srate/fs or the form. MAT v7.3 and linked external .fdt files are not supported. Maximum 32 EEG channels and 100,000 samples for tabular inputs.
      </div>

      <div className={styles.sampleActions}>
        <span>New to testing? The synthetic sample contains 1,024 simulated samples at 256 Hz across three channels; it is not clinical data.</span>
        <a className={styles.sampleDownload} href="/neuroweave_synthetic_eeg.csv" download>Download sample CSV</a>
        <button className={styles.sampleLoad} type="button" onClick={() => void loadSampleRecording()} disabled={sampleLoading || busy}>
          {sampleLoading ? 'Loading sample…' : 'Load sample into analyzer'}
        </button>
      </div>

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
          {analysis.ignored_columns?.length ? (
            <p className={styles.methodNote}>Non-signal CSV columns excluded from EEG calculations: {analysis.ignored_columns.join(', ')}. Rename a column first if it is actually an EEG electrode.</p>
          ) : null}

          {(() => {
            const activeChannel = analysis.channels.find(channel => channel.name === selectedChannel) ?? analysis.channels[0];
            if (!activeChannel) return null;
            const bands = BAND_NAMES.map(band => ({
              name: band,
              value: activeChannel.bands[band]?.resolvable ? activeChannel.bands[band].relative_percent : 0,
              resolvable: Boolean(activeChannel.bands[band]?.resolvable),
            }));
            const quality = activeChannel.quality_metrics;
            const channelsWithPreview = analysis.channels.filter(channel => (channel.preview_values?.length ?? 0) > 0);
            const duration = Math.max(analysis.duration_seconds, 0.001);
            const visibleDuration = Math.min(
              duration,
              Math.max(Math.min(1, duration), duration / zoomLevel),
            );
            const windowStart = Math.max(
              0,
              Math.min(duration - visibleDuration, playbackPosition - visibleDuration / 2),
            );
            const windowEnd = Math.min(duration, windowStart + visibleDuration);
            const previewCount = channelsWithPreview[0]?.preview_values?.length ?? 0;
            const lastSampleIndex = Math.max(previewCount - 1, 1);
            const sampleStart = Math.floor((windowStart / duration) * lastSampleIndex);
            const sampleEnd = Math.min(
              previewCount,
              Math.max(sampleStart + 2, Math.ceil((windowEnd / duration) * lastSampleIndex) + 1),
            );
            const cursorX = 70 + Math.max(
              0,
              Math.min(1, (playbackPosition - windowStart) / visibleDuration),
            ) * 820;
            const laneHeight = 78;
            const chartHeight = Math.max(laneHeight, channelsWithPreview.length * laneHeight);
            return (
              <div className={styles.visuals}>
                <section className={styles.visualCard}>
                  <div className={styles.visualHeading}>
                    <div><span className={styles.eyebrow}>RECORDED SIGNAL</span><h3>EEG waveform preview</h3></div>
                    <span>{analysis.duration_seconds.toFixed(2)} s · {activeChannel.signal_units || 'source units'}</span>
                  </div>
                  <div className={styles.channelPicker} aria-label="Select focused EEG channel">
                    {analysis.channels.map(channel => (
                      <button key={channel.name} type="button" className={channel.name === activeChannel.name ? styles.channelActive : styles.channelButton} onClick={() => { setSelectedChannel(channel.name); setAutoFocus(false); }} aria-pressed={channel.name === activeChannel.name}>
                        {channel.name}
                      </button>
                    ))}
                  </div>
                  {channelsWithPreview.length ? (
                    <>
                    <div className={styles.playbackControls}>
                      <div className={styles.playbackStatus}>
                        <span>RECORDED SIGNAL PLAYBACK</span>
                        <b>{playbackPosition.toFixed(1)} s / {analysis.duration_seconds.toFixed(2)} s</b>
                      </div>
                      <div className={styles.playbackActions}>
                        <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => {
                            const shouldPlay = !playbackPlaying;
                            if (shouldPlay && playbackPosition >= analysis.duration_seconds) {
                              setPlaybackPosition(0);
                            }
                            setPlaybackPlaying(shouldPlay);
                          }}
                          aria-pressed={playbackPlaying}
                          aria-label={playbackPlaying ? 'Pause waveform playback' : 'Play waveform playback'}
                        >
                          {playbackPlaying ? <Pause size={13} /> : <Play size={13} />}
                          {playbackPlaying ? 'Pause' : 'Play'}
                        </button>
                        <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => setPlaybackPosition(current => Math.max(0, current - 5))}
                          aria-label="Rewind waveform by five seconds"
                        >
                          <Rewind size={13} /> Rewind 5s
                        </button>
                        <label className={styles.speedControl}>
                          <span>Speed</span>
                          <select value={playbackSpeed} onChange={event => setPlaybackSpeed(Number(event.target.value))} aria-label="Playback speed">
                            <option value={0.25}>0.25×</option>
                            <option value={0.5}>0.5×</option>
                            <option value={1}>1×</option>
                            <option value={2}>2×</option>
                            <option value={4}>4×</option>
                          </select>
                        </label>
                        <label className={styles.speedControl}>
                           <span>Auto cycle</span>
                           <select value={autoFocusInterval} onChange={event => setAutoFocusInterval(Number(event.target.value))} aria-label="Automatic channel switch interval">
                             <option value={2}>2 s</option>
                             <option value={3}>3 s</option>
                             <option value={5}>5 s</option>
                             <option value={10}>10 s</option>
                           </select>
                         </label>
                         <button
                          type="button"
                          className={`${styles.playbackButton} ${autoFocus ? styles.playbackButtonSelected : ''}`}
                          onClick={() => setAutoFocus(current => !current)}
                          aria-pressed={autoFocus}
                          aria-label="Toggle automatic channel focus"
                        >
                          Auto channel switch {autoFocus ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => setZoomLevel(current => Math.min(16, current * 2))}
                          disabled={zoomLevel >= 16}
                          aria-label="Zoom in on waveform"
                        >
                          <ZoomIn size={13} /> Zoom in
                        </button>
                        <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => setZoomLevel(current => Math.max(1, current / 2))}
                          disabled={zoomLevel <= 1}
                          aria-label="Zoom out on waveform"
                        >
                          <ZoomOut size={13} /> Zoom out
                        </button>
                        <label className={styles.zoomControl}>
                           <span>Manual zoom</span>
                           <input type="range" min="1" max="16" step="0.5" value={zoomLevel} onChange={event => setZoomLevel(Number(event.target.value))} aria-label="Manual waveform zoom" />
                           <b>{zoomLevel.toFixed(1)}×</b>
                         </label>
                         <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => setZoomLevel(1)}
                          disabled={zoomLevel <= 1}
                          aria-label="Reset waveform zoom"
                        >
                          <RotateCcw size={13} /> Reset zoom
                        </button>
                      </div>
                    </div>
                    <div className={styles.multiWaveform}>
                      <svg
                        viewBox={`0 0 900 ${chartHeight}`}
                        style={{ height: `${chartHeight}px` }}
                        preserveAspectRatio="none"
                        role="img"
                        aria-label={`Synchronized EEG waveform preview for ${channelsWithPreview.length} channels`}
                      >
                        {channelsWithPreview.map((channel, index) => {
                          const values = channel.preview_values ?? [];
                          const visibleValues = values.slice(sampleStart, sampleEnd);
                          const channelMin = Math.min(...values);
                          const channelMax = Math.max(...values);
                          const laneTop = index * laneHeight;
                          const focused = channel.name === activeChannel.name;
                          return (
                            <g key={channel.name}>
                              <rect x="0" y={laneTop} width="900" height={laneHeight} className={focused ? styles.channelLaneFocused : styles.channelLane} />
                              <line x1="70" x2="890" y1={laneTop + laneHeight - 1} y2={laneTop + laneHeight - 1} className={styles.waveGrid} />
                              <text x="10" y={laneTop + 42} className={focused ? styles.channelLaneLabelFocused : styles.channelLaneLabel}>{channel.name}</text>
                              <path
                                d={signalPath(visibleValues, laneTop + 5, laneHeight - 10, 70, 820, channelMin, channelMax)}
                                className={focused ? styles.channelTraceFocused : styles.channelTrace}
                              />
                            </g>
                          );
                        })}
                        <line x1={cursorX} x2={cursorX} y1="0" y2={chartHeight} className={styles.playbackCursor} />
                      </svg>
                    </div>
                    <div className={styles.waveLabels}>
                      <span>{windowStart.toFixed(2)} s</span>
                      <span>{((windowStart + windowEnd) / 2).toFixed(2)} s</span>
                      <span>{windowEnd.toFixed(2)} s</span>
                    </div>
                    <p className={styles.channelLegend}>All {channelsWithPreview.length} channel traces share one timeline and playback cursor. Select a channel above to inspect its metrics; each trace uses its own relative vertical scale.</p>
                    </>
                  ) : (
                    <p className={styles.methodNote}>Waveform preview is not available for this result.</p>
                  )}
                </section>

                <div className={styles.visualRow}>
                  <section className={styles.visualCard}>
                    <div className={styles.visualHeading}><div><span className={styles.eyebrow}>SPECTRAL SUMMARY</span><h3>Relative band power · {activeChannel.name}</h3></div><span>relative %</span></div>
                    <div className={styles.bandBars}>
                      {bands.map(band => (
                        <div className={styles.bandRow} key={band.name}>
                          <span>{band.name.toUpperCase()}</span>
                          <div className={styles.bandTrack}><div className={styles.bandFill} style={{ width: String(Math.max(0, Math.min(100, band.value))) + '%' }} /></div>
                          <b>{band.resolvable ? band.value.toFixed(1) + '%' : 'N/R'}</b>
                        </div>
                      ))}
                    </div>
                    <p className={styles.filterHelp}>Welch PSD estimates within the displayed frequency bands; relative values sum to approximately 100% across resolvable bands.</p>
                  </section>

                  <section className={styles.visualCard}>
                    <div className={styles.visualHeading}><div><span className={styles.eyebrow}>SIGNAL QUALITY</span><h3>Artifact screening · {activeChannel.name}</h3></div><span>{activeChannel.quality_flags.length ? activeChannel.quality_flags.length + ' flag(s)' : 'No simple flags'}</span></div>
                    <div className={styles.qualityMetrics}>
                      <div><small>ROBUST OUTLIER SAMPLES</small><b>{quality?.outlier_sample_percent?.toFixed(2) ?? '0.00'}%</b></div>
                      <div><small>FLATLINE WINDOWS</small><b>{quality?.flatline_window_percent?.toFixed(2) ?? '0.00'}%</b></div>
                    </div>
                    {activeChannel.quality_flags.length ? (
                      <div className={styles.flagList}>{activeChannel.quality_flags.map(flag => <span key={flag}>{humanizeFlag(flag)}</span>)}</div>
                    ) : (
                      <p className={styles.filterHelp}>No simple heuristic flags detected. This does not certify the recording as artifact-free.</p>
                    )}
                  </section>
                </div>
              </div>
            );
          })()}

          <div className={styles.filterSummary}>
            Processing: high-pass {analysis.filter_settings?.highpass_hz ?? 'off'} Hz · low-pass {analysis.filter_settings?.lowpass_hz ?? 'off'} Hz · notch {analysis.filter_settings?.notch_hz ?? 'off'} Hz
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
