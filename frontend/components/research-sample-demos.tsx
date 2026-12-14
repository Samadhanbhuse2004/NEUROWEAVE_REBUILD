'use client';

import { useState } from 'react';
import styles from './research-sample-demos.module.css';

type SampleKind = 'eeg' | 'mri' | 'blood';

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = '\uFEFF' + rows.map(row => row.map(value =>
    '"' + String(value).replace(/"/g, '""') + '"'
  ).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pathFor(values: number[], width = 760, height = 150) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 0.0001);
  return values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * width;
    const y = height - ((value - min) / span) * (height - 18) - 9;
    return (index ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }).join(' ');
}

function makeEegSample() {
  const sampleRate = 256;
  const count = 1024;
  const names = ['Fp1', 'Fp2', 'Cz'];
  const channels = names.map((_, channelIndex) => Array.from({ length: count }, (_, index) => {
    const time = index / sampleRate;
    const signal =
      18 * Math.sin(2 * Math.PI * (9 + channelIndex) * time) +
      7 * Math.sin(2 * Math.PI * 2.5 * time) +
      1.8 * Math.sin(index * 12.9898 + channelIndex * 78.233);
    const artefact = channelIndex === 0 && index >= 400 && index < 450
      ? 110 + 5 * Math.sin((index - 400) * 0.55)
      : 0;
    return Number((signal + artefact).toFixed(4));
  }));
  const outliers = channels[0].filter(value => Math.abs(value) > 75).length;
  const qualityScore = Math.max(0, Math.min(100, Math.round(100 - (outliers / count) * 260)));
  return { sampleRate, count, names, channels, outliers, qualityScore };
}

function EegDemo() {
  const [sample, setSample] = useState<ReturnType<typeof makeEegSample> | null>(null);
  return (
    <section className={styles.panel} aria-labelledby="eeg-sample-title">
      <div className={styles.top}>
        <div>
          <span className={styles.kicker}>LOCAL SYNTHETIC DATA · NO LOGIN REQUIRED</span>
          <h2 id="eeg-sample-title">Quick EEG demo</h2>
          <p>Load a generated three-channel waveform, inspect a transparent quality heuristic, and export a CSV report. This is a demo calculation, not the backend EEG analysis pipeline.</p>
        </div>
        <span className={styles.tag}>EEG</span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => setSample(makeEegSample())}>Load Sample EEG</button>
        {sample && <>
          <button type="button" className={styles.secondary} onClick={() => downloadCsv('neuroweave_sample_eeg_signal.csv', [
            ['time_s', ...sample.names],
            ...Array.from({ length: sample.count }, (_, index) => [
              (index / sample.sampleRate).toFixed(4),
              ...sample.channels.map(channel => channel[index]),
            ]),
          ])}>Download Sample Signal CSV</button>
          <button type="button" className={styles.secondary} onClick={() => downloadCsv('neuroweave_sample_eeg_report.csv', [
            ['metric', 'value', 'unit', 'method'],
            ['sample_count', sample.count, 'samples', 'generated synthetic waveform'],
            ['sampling_rate', sample.sampleRate, 'Hz', 'fixed demo setting'],
            ['channel_count', sample.names.length, 'channels', 'Fp1, Fp2, Cz'],
            ['outlier_samples', sample.outliers, 'samples', 'Fp1 absolute amplitude > 75 demo units'],
            ['quality_score', sample.qualityScore, 'out of 100', '100 - 260 × outlier fraction; illustrative heuristic only'],
          ])}>Download Report CSV</button>
        </>}
      </div>
      {sample ? (
        <div className={styles.results}>
          <div className={styles.metrics}>
            <div><small>SAMPLES</small><b>{sample.count.toLocaleString()}</b></div>
            <div><small>SAMPLING RATE</small><b>{sample.sampleRate} Hz</b></div>
            <div><small>CHANNELS</small><b>{sample.names.length}</b></div>
            <div><small>DEMO QUALITY SCORE</small><b>{sample.qualityScore}/100</b></div>
          </div>
          <div className={styles.chart}>
            <svg viewBox="0 0 760 150" role="img" aria-label="Synthetic EEG waveform preview">
              {[35, 75, 115].map(y => <line key={y} x1="0" x2="760" y1={y} y2={y} className={styles.gridLine} />)}
              <path d={pathFor(sample.channels[0].slice(0, 512))} className={styles.wave} />
            </svg>
            <div className={styles.chartCaption}>Fp1 · first 2 seconds · synthetic waveform</div>
          </div>
          <p className={styles.note}>The score is an intentionally simple outlier-only heuristic. It does not measure clinical EEG quality or replace the full analysis pipeline. The generated artefact is included to make the demo's limitation visible.</p>
        </div>
      ) : <p className={styles.empty}>Select “Load Sample EEG” to generate the sample and enable CSV exports.</p>}
    </section>
  );
}

function syntheticSnr() {
  const signal: number[] = [];
  const background: number[] = [];
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = (x - 31.5) / 23;
      const dy = (y - 31.5) / 28;
      const noise = 3.5 * Math.sin(x * 12.9898 + y * 78.233);
      if (dx * dx + dy * dy < 1) signal.push(90 + 10 * Math.cos(dx * 5) + noise);
      else background.push(noise);
    }
  }
  const mean = signal.reduce((sum, value) => sum + value, 0) / signal.length;
  const noiseMean = background.reduce((sum, value) => sum + value, 0) / background.length;
  const noiseSd = Math.sqrt(background.reduce((sum, value) => sum + (value - noiseMean) ** 2, 0) / background.length);
  return Number((mean / Math.max(noiseSd, 0.001)).toFixed(1));
}

function MriSlice({ plane }: { plane: 'Axial' | 'Coronal' | 'Sagittal' }) {
  const shape = plane === 'Axial'
    ? { rx: 66, ry: 54, rotate: 0 }
    : plane === 'Coronal'
      ? { rx: 55, ry: 66, rotate: 0 }
      : { rx: 47, ry: 68, rotate: -8 };
  const gradientId = 'slice-' + plane.toLowerCase();
  return (
    <svg className={styles.slice} viewBox="0 0 180 180" role="img" aria-label={'Synthetic ' + plane + ' MRI slice illustration'}>
      <defs>
        <radialGradient id={gradientId}><stop offset="0" stopColor="#d9e0e3" /><stop offset=".7" stopColor="#87949c" /><stop offset="1" stopColor="#273744" /></radialGradient>
      </defs>
      <rect width="180" height="180" rx="10" fill="#07111b" />
      <g transform={'rotate(' + shape.rotate + ' 90 90)'}>
        <ellipse cx="90" cy="90" rx={shape.rx + 7} ry={shape.ry + 7} fill="#354650" />
        <ellipse cx="90" cy="90" rx={shape.rx} ry={shape.ry} fill={'url(#' + gradientId + ')'} />
        <ellipse cx="90" cy="90" rx={shape.rx * .73} ry={shape.ry * .72} fill="#aab5bb" opacity=".45" />
        <path d="M90 38 C72 56 73 73 88 86 C74 101 75 119 90 142 M90 38 C108 56 107 73 92 86 C106 101 105 119 90 142" fill="none" stroke="#e3e8e9" strokeWidth="4" opacity=".58" />
        <path d="M50 81 C68 68 76 72 87 91 M130 81 C112 68 104 72 93 91 M54 111 C69 125 78 119 87 101 M126 111 C111 125 102 119 93 101" fill="none" stroke="#53646d" strokeWidth="5" opacity=".8" />
        <ellipse cx="90" cy="90" rx="10" ry="19" fill="#243541" opacity=".8" />
      </g>
      <text x="9" y="16" fill="#a8bdc8" fontSize="7" letterSpacing="1">{plane.toUpperCase()} · SYNTHETIC</text>
    </svg>
  );
}

function MriDemo() {
  const [loaded, setLoaded] = useState(false);
  const snr = syntheticSnr();
  return (
    <section className={styles.panel} aria-labelledby="mri-sample-title">
      <div className={styles.top}>
        <div>
          <span className={styles.kicker}>GENERATED EXAMPLE · NOT A REAL SCAN</span>
          <h2 id="mri-sample-title">Sample MRI viewer</h2>
          <p>Preview three labelled illustrative slices and a computed SNR from a deterministic synthetic image/noise field. No file is uploaded or processed.</p>
        </div>
        <span className={styles.tag}>MRI</span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => setLoaded(true)}>Load Sample MRI</button>
      </div>
      {loaded ? (
        <div className={styles.results}>
          <div className={styles.metrics}>
            <div><small>VOLUME DIMENSIONS</small><b>192 × 224 × 160</b></div>
            <div><small>VOXEL COUNT</small><b>6,881,280</b></div>
            <div><small>SLICE VIEWS</small><b>3 planes</b></div>
            <div><small>SYNTHETIC SNR</small><b>{snr} : 1</b></div>
          </div>
          <div className={styles.sliceGrid}>
            <div><MriSlice plane="Axial" /><span>Axial central slice</span></div>
            <div><MriSlice plane="Coronal" /><span>Coronal central slice</span></div>
            <div><MriSlice plane="Sagittal" /><span>Sagittal central slice</span></div>
          </div>
          <p className={styles.note}>Dimensions are demo metadata. The slice artwork is an SVG illustration, not a medical image volume. SNR is computed on a small generated 2D signal/noise field and is not an MRI scanner-quality measurement.</p>
        </div>
      ) : <p className={styles.empty}>Select “Load Sample MRI” to show the sample dimensions, SNR and three slice illustrations.</p>}
    </section>
  );
}

const BLOOD_ROWS = [
  { marker: 'Hemoglobin', value: '13.8', unit: 'g/dL', range: '12.0–16.0' },
  { marker: 'WBC', value: '7.4', unit: '10³/µL', range: '4.0–11.0' },
  { marker: 'Platelets', value: '252', unit: '10³/µL', range: '150–450' },
];
const HEMOGLOBIN_TREND = [12.7, 13.1, 13.8];

function BloodDemo() {
  const [loaded, setLoaded] = useState(false);
  const points = HEMOGLOBIN_TREND.map((value, index) => {
    const x = 30 + index * 295;
    const y = 128 - ((value - 12) / 2) * 90;
    return x + ',' + y;
  }).join(' ');
  return (
    <section className={styles.panel} aria-labelledby="blood-sample-title">
      <div className={styles.top}>
        <div>
          <span className={styles.kicker}>SYNTHETIC LAB VALUES · ILLUSTRATIVE ONLY</span>
          <h2 id="blood-sample-title">Sample blood report</h2>
          <p>Load a sample CBC table and a small hemoglobin trend chart. Values are invented for demonstration and are not a person's test results.</p>
        </div>
        <span className={styles.tag}>BLOOD</span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => setLoaded(true)}>Load Sample Blood Report</button>
        {loaded && <button type="button" className={styles.secondary} onClick={() => downloadCsv('neuroweave_sample_blood_report.csv', [
          ['marker', 'value', 'unit', 'illustrative_reference_interval', 'data_type'],
          ...BLOOD_ROWS.map(row => [row.marker, row.value, row.unit, row.range, 'synthetic demonstration']),
          ['Hemoglobin trend T1', HEMOGLOBIN_TREND[0], 'g/dL', 'not applicable', 'synthetic history'],
          ['Hemoglobin trend T2', HEMOGLOBIN_TREND[1], 'g/dL', 'not applicable', 'synthetic history'],
          ['Hemoglobin trend T3', HEMOGLOBIN_TREND[2], 'g/dL', 'not applicable', 'synthetic history'],
        ])}>Download Sample Report CSV</button>}
      </div>
      {loaded ? (
        <div className={styles.results}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Marker</th><th>Sample value</th><th>Unit</th><th>Illustrative interval</th></tr></thead>
              <tbody>{BLOOD_ROWS.map(row => <tr key={row.marker}><td>{row.marker}</td><td>{row.value}</td><td>{row.unit}</td><td>{row.range}</td></tr>)}</tbody>
            </table>
          </div>
          <div className={styles.trend}>
            <div className={styles.trendTop}><b>Hemoglobin trend (synthetic)</b><span>12.7 → 13.1 → 13.8 g/dL</span></div>
            <svg viewBox="0 0 650 160" role="img" aria-label="Synthetic hemoglobin trend rising across three sample dates">
              {[30, 70, 110].map(y => <line key={y} x1="20" x2="630" y1={y} y2={y} className={styles.gridLine} />)}
              <polyline points={points} className={styles.trendLine} />
              {HEMOGLOBIN_TREND.map((value, index) => <g key={index}><circle cx={30 + index * 310} cy={128 - ((value - 12) / 2) * 90} r="5" className={styles.trendDot} /><text x={30 + index * 310} y="151" textAnchor="middle" className={styles.axisText}>{'T' + (index + 1) + ' · ' + value}</text></g>)}
            </svg>
          </div>
          <p className={styles.note}>The upward line is only a visual sequence of invented values. It must not be interpreted as a medical improvement or used to compare real laboratory results. Reference intervals vary by laboratory and patient context.</p>
        </div>
      ) : <p className={styles.empty}>Select “Load Sample Blood Report” to display the CBC table and synthetic trend chart.</p>}
    </section>
  );
}

export default function ResearchSampleDemos({ kind }: { kind: SampleKind }) {
  if (kind === 'eeg') return <EegDemo />;
  if (kind === 'mri') return <MriDemo />;
  return <BloodDemo />;
}
