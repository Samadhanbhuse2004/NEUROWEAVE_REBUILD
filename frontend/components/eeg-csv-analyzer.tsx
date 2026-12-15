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



function signalPath(values: number[]) {
  if (!values.length) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, Number.EPSILON);
  const left = 8;
  const width = 884;
  const top = 10;
  const height = 160;
  return values.map((value, index) => {
    const x = left + (index / Math.max(values.length - 1, 1)) * width;
    const y = top + (1 - (value - min) / span) * height;
    return (index === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
  }).join(' ');
}

function humanizeFlag(flag: string) {
  return flag.replace(/_/g, ' ');
}

export default function EegCsvAnalyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [sampleRate, setSampleRate] = useState('');
  const [highpassHz, setHighpassHz] = useState('0');
  const [lowpassHz, setLowpassHz] = useState('0');
  const [notchHz, setNotchHz] = useState('0');
  const [selectedChannel, setSelectedChannel] = useState('');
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
  // marker and timeline slider are driven by this state, not a CSS animation.
  useEffect(() => {
    if (!playbackPlaying || !analysis || analysis.duration_seconds <= 0) return;
    const timer = window.setInterval(() => {
      setPlaybackPosition(current =>
        Math.min(analysis.duration_seconds, current + 0.1)
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [playbackPlaying, analysis]);

  useEffect(() => {
    if (analysis && playbackPosition >= analysis.duration_seconds) {
      setPlaybackPlaying(false);
    }
  }, [analysis, playbackPosition]);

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
              else if (nextFile?.name.toLowerCase().endsWith('.csv')) setSampleRate('');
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
            <span>{file?.name.toLowerCase().endsWith('.mat') ? 'MAT sampling rate (Hz; optional if stored in file)' : 'CSV sampling rate (Hz; required)'}</span>
            <input
              type="number"
              min="2"
              max="4096"
              step="any"
              value={sampleRate}
              onChange={event => setSampleRate(event.target.value)}
              required={!file || file.name.toLowerCase().endsWith('.csv')}
            />
            <small>Enter the exact sampling rate from the recording metadata. The built-in synthetic sample uses 256 Hz.</small>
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
        <b>CSV:</b> one row per consecutive time sample, one numeric column per EEG channel, and the exact sampling rate. CHB-MIT timestamp tables and the BEED_Data.csv X1-X16 + y classification table are not continuous waveform inputs. <b>EDF/EDF+:</b> read from headers. <b>BrainVision ZIP:</b> one flat .vhdr/.eeg/.vmrk triplet. <b>BDF/FIF:</b> MNE readers. <b>SET:</b> embedded-data EEGLAB only. <b>MAT:</b> numeric 2-D matrix with samples × channels (or transposed); sampling rate comes from srate/fs or the form. MAT v7.3 and linked external .fdt files are not supported. Maximum 32 EEG channels and 100,000 samples for tabular inputs.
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

          {(() => {
            const activeChannel = analysis.channels.find(channel => channel.name === selectedChannel) ?? analysis.channels[0];
            if (!activeChannel) return null;
            const bands = BAND_NAMES.map(band => ({
              name: band,
              value: activeChannel.bands[band]?.resolvable ? activeChannel.bands[band].relative_percent : 0,
              resolvable: Boolean(activeChannel.bands[band]?.resolvable),
            }));
            const quality = activeChannel.quality_metrics;
            const previewValues = activeChannel.preview_values ?? [];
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
            const lastSampleIndex = Math.max(previewValues.length - 1, 1);
            const sampleStart = Math.floor((windowStart / duration) * lastSampleIndex);
            const sampleEnd = Math.min(
              previewValues.length,
              Math.max(sampleStart + 2, Math.ceil((windowEnd / duration) * lastSampleIndex) + 1),
            );
            const visibleValues = previewValues.slice(sampleStart, sampleEnd);
            const cursorX = Math.max(
              0,
              Math.min(900, ((playbackPosition - windowStart) / visibleDuration) * 900),
            );
            return (
              <div className={styles.visuals}>
                <section className={styles.visualCard}>
                  <div className={styles.visualHeading}>
                    <div><span className={styles.eyebrow}>RECORDED SIGNAL</span><h3>EEG waveform preview</h3></div>
                    <span>{analysis.duration_seconds.toFixed(2)} s · {activeChannel.signal_units || 'source units'}</span>
                  </div>
                  <div className={styles.channelPicker} aria-label="Select EEG channel">
                    {analysis.channels.map(channel => (
                      <button key={channel.name} type="button" className={channel.name === activeChannel.name ? styles.channelActive : styles.channelButton} onClick={() => setSelectedChannel(channel.name)} aria-pressed={channel.name === activeChannel.name}>
                        {channel.name}
                      </button>
                    ))}
                  </div>
                  {activeChannel.preview_values?.length ? (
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
                        <button
                          type="button"
                          className={styles.playbackButton}
                          onClick={() => setZoomLevel(current => Math.min(8, current * 2))}
                          disabled={zoomLevel >= 8}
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
                    <div className={styles.timelineControls}>
                      <label className={styles.timelineLabel}>
                        <span>Timeline</span>
                        <input
                          type="range"
                          min="0"
                          max={analysis.duration_seconds}
                          step={Math.max(analysis.duration_seconds / 1000, 0.01)}
                          value={Math.min(playbackPosition, analysis.duration_seconds)}
                          onChange={event => setPlaybackPosition(Number(event.target.value))}
                          aria-label="Seek through EEG recording"
                        />
                        <b>{playbackPosition.toFixed(2)} s</b>
                      </label>
                      <span className={styles.zoomLabel}>Zoom {zoomLevel}×</span>
                    </div>
                    <div className={styles.waveform}>
                      <svg viewBox="0 0 900 180" role="img" aria-label={'Recorded EEG waveform preview for ' + activeChannel.name}>
                        {[30, 70, 110, 150].map(y => <line key={y} x1="0" x2="900" y1={y} y2={y} className={styles.waveGrid} />)}
                        <path d={signalPath(visibleValues)} className={styles.waveLine} />
                        <line x1={cursorX} x2={cursorX} y1="0" y2="180" className={styles.playbackCursor} />
                      </svg>
                      <div className={styles.waveLabels}>
                        <span>{windowStart.toFixed(2)} s</span>
                        <span>{((windowStart + windowEnd) / 2).toFixed(2)} s</span>
                        <span>{windowEnd.toFixed(2)} s</span>
                      </div>
                    </div>
                    </>
                  ) : (
                    <p className={styles.methodNote}>Waveform preview is not available for this result.</p>
                  )}
                </section>

                <div className={styles.visualRow}>
                  <section className={styles.visualCard}>
                    <div className={styles.visualHeading}><div><span className={styles.eyebrow}>SPECTRAL SUMMARY</span><h3>Relative band power</h3></div><span>relative %</span></div>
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
                    <div className={styles.visualHeading}><div><span className={styles.eyebrow}>SIGNAL QUALITY</span><h3>Artifact screening heuristics</h3></div><span>{activeChannel.quality_flags.length ? activeChannel.quality_flags.length + ' flag(s)' : 'No simple flags'}</span></div>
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
