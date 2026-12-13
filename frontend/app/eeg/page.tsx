import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="eeg"
    eyebrow="NEUROWEAVE / SIGNAL INTELLIGENCE"
    title="EEG Signal Lab"
    description="A workspace for CSV EEG ingestion, channel quality review and reproducible signal-processing experiments."
    accept=".csv"
    formats={['Wide-format CSV']}
    metrics={[
      { label: 'INPUT FORMAT', value: 'CSV', note: 'Numeric channel columns' },
      { label: 'CHANNELS', value: '1–32', note: 'Detected automatically' },
      { label: 'PSD METHOD', value: 'Welch', note: 'Hann window · 50% overlap' },
      { label: 'CURRENT MODE', value: 'Research', note: 'No clinical interpretation' },
    ]}
  />;
}
