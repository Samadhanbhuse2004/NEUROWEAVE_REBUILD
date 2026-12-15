'use client';

import { useState } from 'react';
import styles from './research-sample-demos.module.css';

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
          <h2 id="eeg-sample-title">EEG Sample Preview</h2>
          <p>Load a generated three-channel waveform, inspect a transparent quality heuristic, and export a CSV report. This illustrative calculation is separate from the backend EEG analysis pipeline.</p>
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
            ['sampling_rate', sample.sampleRate, 'Hz', 'fixed sample setting'],
            ['channel_count', sample.names.length, 'channels', 'Fp1, Fp2, Cz'],
            ['outlier_samples', sample.outliers, 'samples', 'Fp1 absolute amplitude > 75 arbitrary sample units'],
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
            <div><small>SAMPLE QUALITY SCORE</small><b>{sample.qualityScore}/100</b></div>
          </div>
          <div className={styles.chart}>
            <svg viewBox="0 0 760 150" role="img" aria-label="Synthetic EEG waveform preview">
              {[35, 75, 115].map(y => <line key={y} x1="0" x2="760" y1={y} y2={y} className={styles.gridLine} />)}
              <path d={pathFor(sample.channels[0].slice(0, 512))} className={styles.wave} />
            </svg>
            <div className={styles.chartCaption}>Fp1 · first 2 seconds · synthetic waveform</div>
          </div>
          <p className={styles.note}>The score is an intentionally simple outlier-only heuristic. It does not measure clinical EEG quality or replace the full analysis pipeline. The generated artefact is included to make the sample's limitations visible.</p>
        </div>
      ) : <p className={styles.empty}>Select “Load Sample EEG” to generate the sample and enable CSV exports.</p>}
    </section>
  );
}

export default function ResearchSampleDemos() {
  return <EegDemo />;
}
