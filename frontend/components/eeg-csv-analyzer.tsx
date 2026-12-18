'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import Link from 'next/link';

import { useEffect, useRef, useState, type FormEvent } from 'react';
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

type SourceSeparationWeight = { channel: string; weight: number };
type SourceSeparationComponent = {
  name: string;
  relative_activation_variance_percent: number;
  peak_to_peak: number;
  preview_values: number[];
  channel_weights: SourceSeparationWeight[];
};
type SourceSeparationResult = {
  algorithm: string;
  component_count: number;
  input_channel_count: number;
  used_channel_count: number;
  sample_rate_hz: number;
  sample_count: number;
  duration_seconds: number;
  components: SourceSeparationComponent[];
  notes: string[];
};

type ActiveSegment = {
  start_sample: number;
  end_sample: number;
  start_seconds: number;
  end_seconds: number;
  duration_seconds: number;
  mean_activity_score: number;
  peak_activity_score: number;
  max_active_channels: number;
};
type ActiveSegmentDetection = {
  algorithm: string;
  window_seconds: number;
  hop_seconds: number;
  total_windows: number;
  active_window_count: number;
  active_percent: number;
  candidate_segment_count: number;
  segments_truncated: boolean;
  active_segments: ActiveSegment[];
  notes: string[];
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
  source_separation?: SourceSeparationResult;
  active_segment_detection?: ActiveSegmentDetection;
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




const BAND_GUIDANCE: Array<{name: string; range: string; english: string; hindi: string; marathi: string}> = [
  {
    name: 'Delta', range: '0.5–4 Hz',
    english: 'Slow activity often seen in deep sleep; context matters.',
    hindi: 'धीमी गतिविधि, जो अक्सर गहरी नींद में दिखती है; संदर्भ महत्त्वपूर्ण है।',
    marathi: 'मंद क्रिया, जी अनेकदा गाढ झोपेत दिसते; संदर्भ महत्त्वाचा असतो.',
  },
  {
    name: 'Theta', range: '4–8 Hz',
    english: 'May increase during drowsiness and light sleep.',
    hindi: 'ऊँघने और हल्की नींद के दौरान बढ़ सकती है।',
    marathi: 'गुंगी आणि हलक्या झोपेत वाढू शकते.',
  },
  {
    name: 'Alpha', range: '8–13 Hz',
    english: 'Often present during relaxed wakefulness, especially eyes closed.',
    hindi: 'आराम की जागृत अवस्था में, विशेषकर आँखें बंद होने पर, अक्सर दिखती है।',
    marathi: 'विश्रांतीच्या जागृत अवस्थेत, विशेषतः डोळे मिटल्यावर, अनेकदा दिसते.',
  },
  {
    name: 'Beta', range: '13–30 Hz',
    english: 'Often associated with alertness and active mental processing.',
    hindi: 'अक्सर सतर्कता और सक्रिय मानसिक प्रक्रिया से जुड़ी होती है।',
    marathi: 'अनेकदा जागरूकता आणि सक्रिय मानसिक प्रक्रियेशी संबंधित असते.',
  },
  {
    name: 'Gamma', range: '30–45 Hz',
    english: 'Higher-frequency activity; scalp recordings can include muscle artefact.',
    hindi: 'उच्च-आवृत्ति गतिविधि; सिर की सतह के रिकॉर्ड में मांसपेशियों का artefact हो सकता है।',
    marathi: 'उच्च-वारंवारतेची क्रिया; टाळूवरील नोंदींमध्ये स्नायूंचा artefact असू शकतो.',
  },
];

function analyzeSyntheticCsv(csvText: string): EegAnalysis {
  const rows = csvText.trim().split(/\r?\n/);
  if (rows.length < 65) throw new Error('The built-in sample does not contain enough waveform samples.');
  const header = rows[0].replace(/^\uFEFF/, '').split(',');
  const channelColumns = header.map((name, index) => ({ name, index })).filter(item => /_uV$/i.test(item.name));
  if (!channelColumns.length) throw new Error('The built-in EEG sample has no recognised signal columns.');
  const sampleRate = 256;
  const valuesByChannel = channelColumns.map(column => ({
    name: column.name.replace(/_uV$/i, ''),
    values: rows.slice(1).map(row => Number(row.split(',')[column.index])).filter(Number.isFinite),
  }));
  if (valuesByChannel.some(channel => channel.values.length < 64)) {
    throw new Error('The built-in sample contains an incomplete channel.');
  }

  const segmentLength = 1 << (Math.min(valuesByChannel[0].values.length, 2048).toString(2).length - 1);
  const step = Math.max(1, segmentLength >> 1);
  const frequencyStep = sampleRate / segmentLength;
  const nyquist = sampleRate / 2;
  const channels: ChannelResult[] = valuesByChannel.map(channel => {
    const psd = new Array(segmentLength / 2 + 1).fill(0);
    let segmentCount = 0;
    for (let start = 0; start + segmentLength <= channel.values.length; start += step) {
      const segment = channel.values.slice(start, start + segmentLength);
      const mean = segment.reduce((sum, value) => sum + value, 0) / segmentLength;
      const real = new Array(segmentLength);
      const imag = new Array(segmentLength).fill(0);
      let windowEnergy = 0;
      for (let index = 0; index < segmentLength; index += 1) {
        const weight = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (segmentLength - 1));
        windowEnergy += weight * weight;
        real[index] = (segment[index] - mean) * weight;
      }

      let reversed = 0;
      for (let index = 1; index < segmentLength; index += 1) {
        let bit = segmentLength >> 1;
        while ((reversed & bit) !== 0) {
          reversed ^= bit;
          bit >>= 1;
        }
        reversed ^= bit;
        if (index < reversed) {
          const realValue = real[index];
          real[index] = real[reversed];
          real[reversed] = realValue;
          const imagValue = imag[index];
          imag[index] = imag[reversed];
          imag[reversed] = imagValue;
        }
      }

      for (let size = 2; size <= segmentLength; size <<= 1) {
        const half = size >> 1;
        const angle = (-2 * Math.PI) / size;
        const stepReal = Math.cos(angle);
        const stepImag = Math.sin(angle);
        for (let base = 0; base < segmentLength; base += size) {
          let twiddleReal = 1;
          let twiddleImag = 0;
          for (let offset = 0; offset < half; offset += 1) {
            const even = base + offset;
            const odd = even + half;
            const oddReal = real[odd] * twiddleReal - imag[odd] * twiddleImag;
            const oddImag = real[odd] * twiddleImag + imag[odd] * twiddleReal;
            const evenReal = real[even];
            const evenImag = imag[even];
            real[even] = evenReal + oddReal;
            imag[even] = evenImag + oddImag;
            real[odd] = evenReal - oddReal;
            imag[odd] = evenImag - oddImag;
            const nextReal = twiddleReal * stepReal - twiddleImag * stepImag;
            twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal;
            twiddleReal = nextReal;
          }
        }
      }

      for (let index = 0; index < psd.length; index += 1) {
        let power = (real[index] * real[index] + imag[index] * imag[index]) / (sampleRate * windowEnergy);
        if (index !== 0 && index !== segmentLength / 2) power *= 2;
        psd[index] += power;
      }
      segmentCount += 1;
    }

    for (let index = 0; index < psd.length; index += 1) psd[index] /= Math.max(segmentCount, 1);
    const bands: Record<string, BandResult> = {};
    for (const [name, lower, nominalUpper] of [
      ['delta', 0.5, 4], ['theta', 4, 8], ['alpha', 8, 13], ['beta', 13, 30], ['gamma', 30, 45],
    ] as Array<[string, number, number]>) {
      const upper = Math.min(nominalUpper, nyquist);
      const indexes = psd.map((_, index) => index).filter(index => {
        const frequency = index * frequencyStep;
        return frequency >= lower && frequency < upper;
      });
      const power = indexes.reduce((sum, index) => sum + psd[index], 0) * frequencyStep;
      bands[name] = { lower_hz: lower, upper_hz: upper, power, relative_percent: 0, resolvable: indexes.length > 0 };
    }
    const totalPower = Object.values(bands).filter(item => item.resolvable).reduce((sum, item) => sum + item.power, 0);
    for (const band of Object.values(bands)) {
      if (band.resolvable && totalPower > 0) band.relative_percent = (band.power / totalPower) * 100;
    }
    const mean = channel.values.reduce((sum, value) => sum + value, 0) / channel.values.length;
    const variance = channel.values.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / channel.values.length;
    const stride = Math.max(1, Math.ceil(channel.values.length / 480));
    return {
      name: channel.name,
      mean,
      standard_deviation: Math.sqrt(variance),
      peak_to_peak: Math.max(...channel.values) - Math.min(...channel.values),
      quality_flags: [],
      signal_units: 'µV',
      band_power_units: 'µV²',
      bands,
      preview_values: channel.values.filter((_, index) => index % stride === 0),
    };
  });

  return {
    processor_version: 'local-demo-1.0',
    analysis_method: 'Welch PSD estimate (Hann window, 50% overlap) calculated locally for the synthetic teaching sample.',
    sample_rate_hz: sampleRate,
    sample_count: valuesByChannel[0].values.length,
    duration_seconds: valuesByChannel[0].values.length / sampleRate,
    channel_count: channels.length,
    frequency_resolution_hz: frequencyStep,
    channels,
    notes: ['Synthetic teaching waveform only. This browser-only demonstration is not a patient recording.', 'Signal-quality heuristics are not calculated in this local demonstration.', 'Band descriptions are general learning context and must not be used to diagnose or infer a neurological condition.'],
    source_format: 'Synthetic CSV',
    filter_settings: { highpass_hz: 0, lowpass_hz: 0, notch_hz: 0 },
  };
}

function pdfSafeText(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function createEegPdf(filename: string, analysis: EegAnalysis): Blob {
  const bandColors: Record<string, string> = {
    delta: '0.20 0.58 0.53', theta: '0.35 0.49 0.72', alpha: '0.57 0.43 0.70',
    beta: '0.73 0.53 0.25', gamma: '0.70 0.34 0.38',
  };
  const pages: string[] = [];
  const pageCount = Math.max(1, Math.ceil(analysis.channels.length / 3));
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const commands: string[] = [];
    const text = (x: number, y: number, size: number, value: string) => {
      commands.push('BT /F1 ' + size + ' Tf ' + x + ' ' + y + ' Td (' + pdfSafeText(value) + ') Tj ET');
    };
    const rect = (x: number, y: number, width: number, height: number, color: string) => {
      commands.push('q ' + color + ' rg ' + x + ' ' + y + ' ' + width + ' ' + height + ' re f Q');
    };
    text(42, 748, 19, 'NEUROWEAVE - EEG SIGNAL REPORT');
    text(42, 727, 9, 'File: ' + filename);
    text(42, 712, 9, 'Generated UTC: ' + new Date().toISOString() + ' | Method: Welch PSD');
    text(42, 697, 9, 'Sampling rate: ' + analysis.sample_rate_hz + ' Hz | Duration: ' + analysis.duration_seconds.toFixed(2) + ' s | Channels: ' + analysis.channel_count);
    text(42, 682, 8, 'Relative share of resolvable band power; not a diagnosis or clinical interpretation.');
    const start = pageIndex * 3;
    const end = Math.min(analysis.channels.length, start + 3);
    for (let channelIndex = start; channelIndex < end; channelIndex += 1) {
      const channel = analysis.channels[channelIndex];
      const top = 646 - ((channelIndex - start) * 190);
      text(42, top, 12, 'Channel: ' + channel.name);
      text(42, top - 15, 8, 'Mean: ' + channel.mean.toFixed(4) + ' ' + (channel.signal_units || 'source units') + ' | SD: ' + channel.standard_deviation.toFixed(4));
      const barX = 42;
      const barY = top - 40;
      const barWidth = 450;
      rect(barX, barY, barWidth, 13, '0.91 0.93 0.95');
      let offset = 0;
      for (const bandName of BAND_NAMES) {
        const band = channel.bands[bandName];
        if (!band || !band.resolvable) continue;
        const width = barWidth * Math.max(0, Math.min(100, band.relative_percent)) / 100;
        if (width > 0) rect(barX + offset, barY, width, 13, bandColors[bandName]);
        offset += width;
      }
      for (let bandIndex = 0; bandIndex < BAND_NAMES.length; bandIndex += 1) {
        const bandName = BAND_NAMES[bandIndex];
        const band = channel.bands[bandName];
        const value = band && band.resolvable ? band.relative_percent.toFixed(1) + '%' : 'N/R';
        text(42 + bandIndex * 91, barY - 17, 8, bandName.toUpperCase() + ': ' + value);
      }
      text(42, barY - 35, 8, 'Quality flags: ' + (channel.quality_metrics ? (channel.quality_flags.length ? channel.quality_flags.join(', ') : 'No simple flags') : 'Not assessed'));
      text(42, barY - 49, 7, 'Band guide: Delta = slow/deep sleep; Theta = drowsiness; Alpha = relaxed wakefulness; Beta = alertness; Gamma = higher-frequency activity.');
    }
    text(42, 42, 8, 'Educational research summary only. General band descriptions are not diagnostic criteria.');
    text(42, 29, 8, 'Do not use this report for medical decisions; seek qualified clinical interpretation.');
    pages.push(commands.join('\n'));
  }

  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const pageRefs = pages.map((_, index) => (4 + index * 2) + ' 0 R').join(' ');
  objects[2] = '<< /Type /Pages /Kids [' + pageRefs + '] /Count ' + pages.length + ' >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((stream, index) => {
    const pageObject = 4 + index * 2;
    const streamObject = pageObject + 1;
    objects[pageObject] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + streamObject + ' 0 R >>';
    objects[streamObject] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
  });
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length;
    pdf += id + ' 0 obj\n' + objects[id] + '\nendobj\n';
  }
  const xrefOffset = pdf.length;
  pdf += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id += 1) {
    pdf += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF';
  return new Blob([pdf], { type: 'application/pdf' });
}

function downloadPdfReport(filename: string, analysis: EegAnalysis) {
  const blob = createEegPdf(filename, analysis);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = safeFileStem(filename) + '_EEG_report.pdf';
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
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

type ViewerMode = 'auto' | 'manual';

function automaticViewerSettings(analysis: EegAnalysis) {
  const duration = Math.max(analysis.duration_seconds, 0.01);
  const renderedPoints = analysis.channels.reduce(
    (total, channel) => total + (channel.preview_values?.length ?? 0),
    0,
  );
  const pointsPerSecond = renderedPoints / duration;
  const targetWindowSeconds = pointsPerSecond > 3500 ? 5 : pointsPerSecond < 250 ? 12 : 8;
  const zoomLevel = Math.max(1, Math.min(16, duration / targetWindowSeconds));
  const playbackSpeed = pointsPerSecond > 3500 || analysis.channels.length >= 24 ? 0.5 : 1;
  const channelSwitchInterval = analysis.channels.length >= 24 ? 5
    : analysis.channels.length >= 12 ? 4 : 3;

  return { zoomLevel, playbackSpeed, channelSwitchInterval };
}

export default function EegCsvAnalyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [isBuiltInSample, setIsBuiltInSample] = useState(false);
  const [uploadConsent, setUploadConsent] = useState(false);
  const demoStartedRef = useRef(false);
  const [sampleRate, setSampleRate] = useState('256');
  const [highpassHz, setHighpassHz] = useState('0');
  const [lowpassHz, setLowpassHz] = useState('0');
  const [notchHz, setNotchHz] = useState('0');
  const [separateSources, setSeparateSources] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [viewerMode, setViewerMode] = useState<ViewerMode>('manual');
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
  const [accountState, setAccountState] = useState<'checking' | 'patient' | 'researcher' | 'signed-out' | 'other-role' | 'unavailable'>('checking');
  const [eegEnabled, setEegEnabled] = useState(false);
  const canAnalyzeUploadedEeg = accountState === 'patient' || accountState === 'researcher';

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

  // Auto mode derives a readable time window and replay pace from recording
  // duration and rendered point density. It never changes the source signal.
  useEffect(() => {
    if (!analysis || viewerMode !== 'auto') return;
    const settings = automaticViewerSettings(analysis);
    setZoomLevel(settings.zoomLevel);
    setPlaybackSpeed(settings.playbackSpeed);
    setAutoFocusInterval(settings.channelSwitchInterval);
  }, [analysis, viewerMode]);

  // Automatic channel focus is part of Auto mode; Manual mode leaves channel
  // selection entirely under the operator's control.
  useEffect(() => {
    if (viewerMode !== 'auto' || !playbackPlaying || !analysis || analysis.channels.length < 2) return;
    const timer = window.setInterval(() => {
      setSelectedChannel(current => {
        const currentIndex = Math.max(0, analysis.channels.findIndex(channel => channel.name === current));
        return analysis.channels[(currentIndex + 1) % analysis.channels.length].name;
      });
    }, autoFocusInterval * 1000);
    return () => window.clearInterval(timer);
  }, [viewerMode, autoFocusInterval, playbackPlaying, analysis]);

  useEffect(() => {
    if (!apiBase) {
      setBackendState('not-configured');
      setAccountState('unavailable');
      return;
    }

    const controller = new AbortController();
    fetchWithTimeout(apiBase + '/auth/me', { credentials: 'include', cache: 'no-store', signal: controller.signal }, 12000)
      .then(async response => {
        if (response.status === 401 || response.status === 403) {
          setAccountState('signed-out');
          return null;
        }
        if (!response.ok) throw new Error('Could not verify your Researcher session.');
        return response.json() as Promise<{ account_type?: string; onboarding_completed?: boolean }>;
      })
      .then(account => {
        if (!account || controller.signal.aborted) return;
        setAccountState(account.onboarding_completed ? (account.account_type === 'researcher' ? 'researcher' : account.account_type === 'patient' ? 'patient' : 'other-role') : 'other-role');
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccountState('unavailable');
      });

    fetchWithTimeout(apiBase + '/health', { credentials: 'include', signal: controller.signal }, 12000)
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
    setSeparateSources(false);
    try {
      const response = await fetch('/neuroweave_synthetic_eeg.csv', { cache: 'no-store' });
      if (!response.ok) throw new Error('The built-in synthetic EEG sample could not be loaded.');
      const sampleText = await response.text();
      const sampleFile = new File([sampleText], 'neuroweave_synthetic_eeg.csv', { type: 'text/csv' });
      const sampleAnalysis = analyzeSyntheticCsv(sampleText);
      setFile(sampleFile);
      setIsBuiltInSample(true);
      setSampleRate('256');
      setFilename(sampleFile.name);
      setAnalysis(sampleAnalysis);
      setSelectedChannel(sampleAnalysis.channels[0]?.name ?? '');
      setPlaybackPlaying(true);
      setPlaybackPosition(0);
      setZoomLevel(1);
      setStatus('Synthetic EEG sample analyzed locally. No sign-in, account, upload or patient data is needed for this demonstration.');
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

    if (isBuiltInSample && file) {
      setBusy(true);
      try {
        const localAnalysis = analyzeSyntheticCsv(await file.text());
        setAnalysis(localAnalysis);
        setFilename(file.name);
        setSelectedChannel(localAnalysis.channels[0]?.name ?? '');
        setPlaybackPlaying(true);
        setPlaybackPosition(0);
        setZoomLevel(1);
          setStatus('Synthetic EEG sample analyzed locally. No sign-in or backend request was used.');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to analyze the local sample.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!apiBase) {
      setError('The live API is not configured. Deploy the FastAPI backend, set NEXT_PUBLIC_API_URL to its HTTPS base URL ending in /api/v1, then rebuild the website.');
      return;
    }
    if (!file) {
      setError('Choose an EEG recording file first.');
      return;
    }
    if (!isBuiltInSample && !uploadConsent) {
      setError('Tick the data-use acknowledgement above before running analysis. Use only authorised synthetic or de-identified research EEG; never upload identifiable patient data.');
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
      body.append('data_consent', 'true');
      if (separateSources) body.append('separate_sources', 'true');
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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') !== '1' || demoStartedRef.current) return;
    demoStartedRef.current = true;
    void loadSampleRecording();
  }, []);

  return (
    <section className={styles.panel} aria-labelledby="eeg-csv-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>EEG SIGNAL PIPELINE · TEMPORARY ANALYSIS</span>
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
            disabled={busy || !canAnalyzeUploadedEeg}
            onChange={event => {
              const nextFile = event.target.files?.[0] ?? null;
              setFile(nextFile);
              setIsBuiltInSample(false);
              setUploadConsent(false);
              setSeparateSources(false);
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

        {file && !isBuiltInSample && (
          <label className={styles.consentRow}>
            <input
              type="checkbox"
              checked={uploadConsent}
              onChange={event => {
                const checked = event.target.checked;
                setUploadConsent(checked);
                if (checked) setError('');
              }}
              required
              aria-describedby="eeg-data-consent-copy"
            />
            <span id="eeg-data-consent-copy">
              <b>Data-use acknowledgement required</b>
              I confirm this is synthetic or de-identified EEG research data, I have permission to process it, and I will not upload identifiable patient information. The selected file is sent to the temporary EEG analysis API and is not saved to the Vault. Read the <Link href="/privacy">Privacy &amp; Data Use Notice</Link>.
            </span>
          </label>
        )}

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

        {file && !isBuiltInSample && (
          <label className={styles.sourceToggle}>
            <input
              type="checkbox"
              checked={separateSources}
              onChange={event => setSeparateSources(event.target.checked)}
              disabled={busy || !canAnalyzeUploadedEeg}
            />
            <span>
              <b>Separate mixed sources (ICA)</b>
              <small>Optional FastICA decomposition · requires at least 3 usable EEG channels and 256 samples. Adds component waveforms and channel mixing weights.</small>
            </span>
          </label>
        )}

        <button className={styles.submit} type="submit" disabled={busy || !file || (!isBuiltInSample && (!canAnalyzeUploadedEeg || !uploadConsent))}>
          {busy ? 'Analyzing recording…' : 'Run EEG analysis'}
        </button>
      </form>

      {busy && (
        <section className={styles.processingStage} role="status" aria-live="polite">
          <div className={styles.processingHeader}><span className={styles.eyebrow}>EEG PROCESSING IN PROGRESS</span><b>Analyzing uploaded recording</b></div>
          <div className={styles.liveTrace} aria-label="Animated processing visual, not a live diagnostic trace"><svg viewBox="0 0 900 90" preserveAspectRatio="none"><path d="M0 46 L55 46 68 40 78 52 91 46 145 46 158 12 171 78 185 46 235 46 249 39 261 54 274 46 328 46 342 18 355 74 368 46 423 46 437 34 450 58 463 46 518 46 532 10 545 80 558 46 613 46 627 37 640 55 653 46 708 46 722 16 735 76 748 46 803 46 817 38 830 54 843 46 900 46"/></svg><span /></div>
          <div className={styles.processingSteps}><span>01 · Validate file</span><span>02 · Read channels</span><span>{separateSources ? '03 · Filter, PSD & ICA' : '03 · Filter & compute PSD'}</span><span>04 · Build waveform preview</span></div>
          <p>Animation shows processing activity only. The measured waveform and metrics appear after the backend returns results.</p>
        </section>
      )}
      {accountState === 'signed-out' && <p className={styles.methodNote}>Guest access is available for the synthetic sample below. Sign in with a completed Patient or Researcher account to select and temporarily analyze an authorised synthetic or de-identified EEG recording. <Link href="/account">Open Account</Link>.</p>}
      {accountState === 'patient' && <p className={styles.methodNote}>Patient access is enabled for temporary EEG analysis. Use synthetic or properly de-identified files only; identifiable patient records are not accepted, and source files are not saved to the Vault.</p>}
      {accountState === 'other-role' && <p className={styles.warning}>Complete Patient or Researcher workspace selection before using manual EEG analysis. The synthetic guest demo remains available.</p>}
      {accountState === 'checking' && <p className={styles.methodNote}>Checking your account access… The synthetic guest demo remains available without an account.</p>}
      {accountState === 'unavailable' && <p className={styles.warning}>Your session could not be verified. You can still run the browser-only synthetic sample; authenticated file processing is unavailable until the account API responds.</p>}
      <div className={styles.processingGrid}>
        <label><span>High-pass (Hz)</span><input type="number" min="0" max="2048" step="0.1" value={highpassHz} onChange={event => setHighpassHz(event.target.value)} disabled={isBuiltInSample || !canAnalyzeUploadedEeg} /><small>0 = off</small></label>
        <label><span>Low-pass (Hz)</span><input type="number" min="0" max="4096" step="0.1" value={lowpassHz} onChange={event => setLowpassHz(event.target.value)} disabled={isBuiltInSample || !canAnalyzeUploadedEeg} /><small>0 = off</small></label>
        <label><span>Notch (Hz)</span><input type="number" min="0" max="4096" step="0.1" value={notchHz} onChange={event => setNotchHz(event.target.value)} disabled={isBuiltInSample || !canAnalyzeUploadedEeg} /><small>Use 50 Hz when below Nyquist</small></label>
      </div>
      <p className={styles.filterHelp}>Optional zero-phase filtering is applied before summaries and waveform previews. Cutoffs must be below the recording’s Nyquist frequency. Start with filters disabled unless your research protocol specifies them.</p>

      <div className={styles.guidance}>
        <b>CSV:</b> wide table with numeric channel columns and a sampling rate. <b>EDF/EDF+:</b> read from headers. <b>BrainVision ZIP:</b> one flat .vhdr/.eeg/.vmrk triplet. <b>BDF/FIF:</b> MNE readers. <b>SET:</b> embedded-data EEGLAB only. <b>MAT:</b> numeric 2-D matrix with samples × channels (or transposed); sampling rate comes from srate/fs or the form. MAT v7.3 and linked external .fdt files are not supported. Maximum 32 EEG channels and 100,000 samples for tabular inputs.
      </div>

      <div className={styles.sampleActions}>
        <span>Built-in sample: 1,024 synthetic samples at 256 Hz across three channels. Runs locally without an account; not clinical data.</span>
        <a className={styles.sampleDownload} href="/neuroweave_synthetic_eeg.csv" download>Download sample CSV</a>
        <button className={styles.sampleLoad} type="button" onClick={() => void loadSampleRecording()} disabled={sampleLoading || busy}>
          {sampleLoading ? 'Analyzing sample…' : 'Run no-sign-in sample demo'}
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
                JSON.stringify({
                  generated_at_utc: new Date().toISOString(),
                  source: { file_name: filename, source_format: analysis.source_format || 'unknown' },
                  analysis,
                }, null, 2),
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
            <button type="button" className={styles.exportButton} onClick={() => downloadPdfReport(filename, analysis)}>
              Download PDF report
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

          {analysis.source_separation && (
            <section className={styles.sourceSection} aria-labelledby="ica-results-title">
              <div className={styles.visualHeading}>
                <div>
                  <span className={styles.eyebrow}>BLIND SOURCE SEPARATION</span>
                  <h3 id="ica-results-title">Independent components · {analysis.source_separation.component_count}</h3>
                </div>
                <span>{analysis.source_separation.algorithm} · {analysis.source_separation.sample_rate_hz} Hz</span>
              </div>
              <p className={styles.sourceIntro}>
                The mixed multichannel recording has been decomposed into statistical component traces. Review each waveform and its strongest channel mixing weights. Components are not labelled as specific brain regions.
              </p>
              <div className={styles.sourceGrid}>
                {analysis.source_separation.components.map(component => {
                  const values = component.preview_values;
                  const minValue = values.length ? Math.min(...values) : 0;
                  const maxValue = values.length ? Math.max(...values) : 1;
                  const weights = [...component.channel_weights]
                    .sort((left, right) => Math.abs(right.weight) - Math.abs(left.weight))
                    .slice(0, 5);
                  return (
                    <article className={styles.sourceCard} key={component.name}>
                      <div className={styles.sourceCardHeader}>
                        <b>{component.name}</b>
                        <span>{component.relative_activation_variance_percent.toFixed(1)}% relative variance</span>
                      </div>
                      <div className={styles.sourceTrace}>
                        <svg viewBox="0 0 940 110" role="img" aria-label={component.name + ' independent component waveform'}>
                          <path className={styles.waveGrid} d="M0 55 H940 M0 25 H940 M0 85 H940" />
                          <path className={styles.waveLine} d={signalPath(values, 8, 92, 10, 920, minValue, maxValue)} />
                        </svg>
                      </div>
                      <div className={styles.sourceWeightsTitle}>STRONGEST CHANNEL MIXING WEIGHTS</div>
                      <div className={styles.sourceWeights}>
                        {weights.map(item => (
                          <div className={styles.sourceWeight} key={item.channel}>
                            <span>{item.channel}</span>
                            <div className={styles.sourceWeightTrack}>
                              <i style={{ width: (Math.abs(item.weight) * 100).toFixed(1) + '%' }} />
                            </div>
                            <b>{item.weight > 0 ? '+' : ''}{item.weight.toFixed(2)}</b>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className={styles.sourceNotes}>
                {analysis.source_separation.notes.map(note => <p key={note}>{note}</p>)}
              </div>
            </section>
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
                      <button key={channel.name} type="button" className={channel.name === activeChannel.name ? styles.channelActive : styles.channelButton} onClick={() => { setSelectedChannel(channel.name); setViewerMode('manual'); }} aria-pressed={channel.name === activeChannel.name}>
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
                      <div className={styles.viewerMode} role="group" aria-label="Waveform display mode">
                        <span>DISPLAY MODE</span>
                        <button
                          type="button"
                          className={`${styles.playbackButton} ${viewerMode === 'auto' ? styles.playbackButtonSelected : ''}`}
                          onClick={() => setViewerMode('auto')}
                          aria-pressed={viewerMode === 'auto'}
                        >
                          Auto
                        </button>
                        <button
                          type="button"
                          className={`${styles.playbackButton} ${viewerMode === 'manual' ? styles.playbackButtonSelected : ''}`}
                          onClick={() => setViewerMode('manual')}
                          aria-pressed={viewerMode === 'manual'}
                        >
                          Manual
                        </button>
                      </div>
                      {viewerMode === 'auto' && (
                        <div className={styles.autoReadout} role="status" aria-live="polite">
                          AUTO VIEW · {Math.min(duration, Math.max(Math.min(1, duration), duration / zoomLevel)).toFixed(1)} s window
                          · {playbackSpeed}× replay · channel scan {autoFocusInterval} s
                        </div>
                      )}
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
                        {viewerMode === 'manual' ? (
                          <>
                            <label className={styles.speedControl}>
                              <span>Speed</span>
                              <select value={playbackSpeed} onChange={event => setPlaybackSpeed(Number(event.target.value))} aria-label="Manual playback speed">
                                <option value={0.25}>0.25×</option>
                                <option value={0.5}>0.5×</option>
                                <option value={1}>1×</option>
                                <option value={2}>2×</option>
                                <option value={4}>4×</option>
                              </select>
                            </label>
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
                          </>
                        ) : (
                          <span className={styles.autoReadout}>Zoom and replay pace are adjusted automatically for this recording.</span>
                        )}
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
                    {analysis.active_segment_detection && (
                      <section className={styles.visualCard} aria-label="Automatically detected candidate active EEG segments">
                        <div className={styles.visualHeading}>
                          <div><span className={styles.eyebrow}>AUTOMATIC SEGMENTATION</span><h3>Candidate active segments</h3></div>
                          <span>{analysis.active_segment_detection.active_percent.toFixed(1)}% of recording</span>
                        </div>
                        <p className={styles.methodNote}>
                          {analysis.active_segment_detection.active_segments.length} candidate region(s) detected from adaptive multi-channel variability and line-length statistics. Select a segment to jump to it in the waveform.
                        </p>
                        {analysis.active_segment_detection.active_segments.length ? (
                          <div className={styles.playbackActions}>
                            {analysis.active_segment_detection.active_segments.slice(0, 12).map((segment, index) => (
                              <button
                                key={segment.start_sample}
                                type="button"
                                className={styles.playbackButton}
                                onClick={() => {
                                  setPlaybackPosition(segment.start_seconds);
                                  setPlaybackPlaying(true);
                                  setViewerMode('manual');
                                  setZoomLevel(Math.max(1, Math.min(16, analysis.duration_seconds / Math.max(1, segment.duration_seconds * 2))));
                                }}
                              >
                                Segment {index + 1} · {segment.start_seconds.toFixed(2)}–{segment.end_seconds.toFixed(2)} s · score {(segment.mean_activity_score * 100).toFixed(0)}%
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className={styles.methodNote}>No candidate active region met the current statistical threshold. The original waveform is retained.</p>
                        )}
                        {analysis.active_segment_detection.segments_truncated && (
                          <p className={styles.methodNote}>Showing the highest-scoring 12 of up to 200 returned candidate segments.</p>
                        )}
                        <details className={styles.methodDetails}>
                          <summary>Detection method &amp; limitations</summary>
                          <p>{analysis.active_segment_detection.algorithm}; {analysis.active_segment_detection.window_seconds.toFixed(2)} s windows with {analysis.active_segment_detection.hop_seconds.toFixed(2)} s hops.</p>
                          {analysis.active_segment_detection.notes.map(note => <p key={note}>{note}</p>)}
                        </details>
                      </section>
                    )}
                    </>
                  ) : (
                    <p className={styles.methodNote}>Waveform preview is not available for this result.</p>
                  )}
                </section>

                <section className={styles.visualCard}>
                  <div className={styles.visualHeading}>
                    <div><span className={styles.eyebrow}>ALL CHANNELS</span><h3>Channel-wise band-power comparison</h3></div>
                    <span>relative %</span>
                  </div>
                  <div className={styles.channelBandChart}>
                    {analysis.channels.map(channel => (
                      <div className={styles.channelBandRow} key={channel.name}>
                        <strong>{channel.name}</strong>
                        <div className={styles.channelStack} role="img" aria-label={channel.name + ' relative band-power distribution'}>
                          {BAND_NAMES.map(bandName => {
                            const band = channel.bands[bandName];
                            const value = band && band.resolvable ? Math.max(0, Math.min(100, band.relative_percent)) : 0;
                            const color = bandName === 'delta' ? '#5ba99b'
                              : bandName === 'theta' ? '#6c91c6'
                              : bandName === 'alpha' ? '#a18ac2'
                              : bandName === 'beta' ? '#c79b56' : '#bd777d';
                            return <span key={bandName} className={styles.bandSegment} style={{ width: value + '%', backgroundColor: color }} title={bandName.toUpperCase() + ': ' + (band && band.resolvable ? value.toFixed(1) + '%' : 'not resolvable')} />;
                          })}
                        </div>
                        <small>{BAND_NAMES.filter(bandName => channel.bands[bandName]?.resolvable).length} / 5 bands resolved</small>
                      </div>
                    ))}
                  </div>
                  <div className={styles.bandLegend}>
                    {BAND_NAMES.map((bandName, index) => {
                      const color = bandName === 'delta' ? '#5ba99b'
                        : bandName === 'theta' ? '#6c91c6'
                        : bandName === 'alpha' ? '#a18ac2'
                        : bandName === 'beta' ? '#c79b56' : '#bd777d';
                      return <span key={bandName}><i style={{ backgroundColor: color }} />{bandName.toUpperCase()}</span>;
                    })}
                  </div>
                  <div className={styles.bandMeaningGrid}>
                    {BAND_GUIDANCE.map(item => (
                      <article className={styles.bandMeaning} key={item.name}>
                        <b>{item.name} <small>{item.range}</small></b>
                        <p><strong>EN</strong> {item.english}</p>
                        <p lang="hi"><strong>HI</strong> {item.hindi}</p>
                        <p lang="mr"><strong>MR</strong> {item.marathi}</p>
                      </article>
                    ))}
                  </div>
                  <details className={styles.methodDetails}>
                    <summary>How was this calculated? / Method &amp; limitations</summary>
                    <p>{analysis.analysis_method}</p>
                    <p>Relative band power is calculated by dividing each resolvable band's estimated power by the sum of the resolvable band powers for that channel. The nominal bands are Delta 0.5–4 Hz, Theta 4–8 Hz, Alpha 8–13 Hz, Beta 13–30 Hz and Gamma 30–45 Hz.</p>
                    <p>The Nyquist frequency is half the sampling rate. Bands above it, and bands without enough frequency bins, are marked N/R. Montage, reference, filters, signal length, age, sleep state and artefacts affect the result. The guest sample uses no backend filter or signal-quality heuristics.</p>
                  </details>
                  <p className={styles.filterHelp}>These are broad educational associations, not rules for interpreting a person. Band power cannot diagnose a condition by itself. Educational prototype · not a medical device · not for diagnosis.</p>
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
                      <div><small>ROBUST OUTLIER SAMPLES</small><b>{quality ? quality.outlier_sample_percent.toFixed(2) + '%' : 'Not assessed'}</b></div>
                      <div><small>FLATLINE WINDOWS</small><b>{quality ? quality.flatline_window_percent.toFixed(2) + '%' : 'Not assessed'}</b></div>
                    </div>
                    {activeChannel.quality_flags.length ? (
                      <div className={styles.flagList}>{activeChannel.quality_flags.map(flag => <span key={flag}>{humanizeFlag(flag)}</span>)}</div>
                    ) : quality ? (
                      <p className={styles.filterHelp}>No simple heuristic flags detected. This does not certify the recording as artefact-free.</p>
                    ) : (
                      <p className={styles.filterHelp}>Quality heuristics were not run for this browser-only synthetic demonstration.</p>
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
        Educational prototype · Not a medical device · Not for diagnosis. Research signal summaries only. CSV values retain their input units; MNE converts EDF EEG values to volts and band powers to V². Estimates depend on montage, reference, filtering, artifacts and recording conditions. They are not a diagnosis or seizure prediction.
      </p>
    </section>
  );
}
