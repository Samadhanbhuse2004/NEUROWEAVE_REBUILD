import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="eeg"
    eyebrow="NEUROWEAVE / SIGNAL INTELLIGENCE"
    title="EEG Signal Lab"
    description="A research workspace for CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF, embedded-data EEGLAB SET and MATLAB MAT EEG recordings, with signal previews, filtering, spectral summaries and quality heuristics."
    accept=".csv,.edf,.zip"
    formats={['CSV / EDF / EDF+', 'BrainVision ZIP', 'BDF / FIF', 'EEGLAB SET*', 'MATLAB MAT*']}
    metrics={[
      { label: 'INPUT FORMAT', value: '7 TYPES', note: 'CSV, EDF, BV, BDF, FIF, SET and MAT' },
      { label: 'CHANNELS', value: '1–32', note: 'EEG channels detected automatically' },
      { label: 'PSD METHOD', value: 'Welch', note: 'Hann window · 50% overlap' },
      { label: 'CURRENT MODE', value: 'Research', note: 'No clinical interpretation' },
    ]}
  />;
}
