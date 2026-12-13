import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="eeg"
    eyebrow="NEUROWEAVE / SIGNAL INTELLIGENCE"
    title="EEG Signal Lab"
    description="A workspace for CSV and EDF/EDF+ EEG ingestion, channel quality review and reproducible signal-processing experiments."
    accept=".csv,.edf,.zip"
    formats={['Wide-format CSV', 'EDF / EDF+', 'BrainVision ZIP']}
    metrics={[
      { label: 'INPUT FORMAT', value: 'CSV + EDF + BV', note: 'BrainVision ZIP via MNE-Python' },
      { label: 'CHANNELS', value: '1–32', note: 'EEG channels detected automatically' },
      { label: 'PSD METHOD', value: 'Welch', note: 'Hann window · 50% overlap' },
      { label: 'CURRENT MODE', value: 'Research', note: 'No clinical interpretation' },
    ]}
  />;
}
